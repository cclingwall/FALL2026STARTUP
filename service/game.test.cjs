const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const app = require('./index');
const { createScorecardStore } = require('./scorecardStore');
const { memoryDatabase } = require('./testSupport/memoryDatabase.cjs');

test('authenticated API saves summaries, isolates players, validates input, and deduplicates milestones', async () => {
  let fail = false;
  const m = memoryDatabase({ beforeWrite(name) { if (fail && name === 'dailyScorecards') throw new Error('Database unavailable'); } });
  app.locals.scorecardStore = createScorecardStore(m.database, m.client);
  const users = new Map(), sessions = new Map();
  app.locals.usersCollection = {
    async insertOne(user) { if (users.has(user._id)) throw Object.assign(new Error('Duplicate'), { code: 11000 }); users.set(user._id, user); },
    async findOne({ _id }) { return users.get(_id) ?? null; }
  };
  app.locals.sessionsCollection = {
    async insertOne(session) { sessions.set(session._id, session); },
    async findOne({ _id, expiresAt }) { const row = sessions.get(_id); return row && row.expiresAt > expiresAt.$gt ? row : null; },
    async deleteOne({ _id }) { sessions.delete(_id); }
  };
  const messages = [];
  app.locals.websocketServer = { clients: new Set([{ readyState: 1, send(text, callback) { messages.push(JSON.parse(text)); callback(); } }]) };
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  async function request(path, { method = 'GET', cookie, body } = {}) {
    const res = await fetch(origin + path, { method,
      headers: { ...(cookie && { Cookie: cookie }), ...(body !== undefined && { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, data: res.status === 204 ? null : await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
  }
  async function account(username) {
    const body = { username, password: 'practice123' };
    assert.equal((await request('/api/auth/register', { method: 'POST', body })).status, 201);
    return (await request('/api/auth/login', { method: 'POST', body })).cookie;
  }
  const base = { mode: 'single', targetNote: 'C', guessedNote: 'C', targetOctave: 4, responseTimeMs: 800 };
  try {
    assert.equal((await request('/api/stats')).status, 401);
    assert.equal((await request('/api/attempts', { method: 'POST', body: base })).status, 401);
    const alice = await account('Alice'), bob = await account('Bob');
    assert.match(users.get('alice').passwordHash, /^[$]2[aby][$]/);
    assert.equal((await request('/api/auth/register', { method: 'POST', body: { username: 'ALICE', password: 'practice123' } })).status, 409);
    assert.equal((await request('/api/auth/login', { method: 'POST', body: { username: 'Alice', password: 'wrong' } })).status, 401);
    let finalBody;
    for (let i = 0; i < 5; i++) {
      finalBody = { ...base, requestId: randomUUID(), usedReferenceC: true, userKey: 'bob', isCorrect: false, timestamp: '1900-01-01' };
      assert.equal((await request('/api/attempts', { method: 'POST', cookie: alice, body: finalBody })).status, 201);
    }
    assert.equal(m.docs('attempts').length, 0);
    assert.equal(m.docs('playerScorecards')[0].attempts, 5);
    assert.equal(messages.length, 1);
    assert.equal((await request('/api/attempts', { method: 'POST', cookie: alice, body: finalBody })).status, 200);
    assert.equal(messages.length, 1);
    assert.equal((await request('/api/attempts', { method: 'POST', cookie: alice, body: { ...finalBody, guessedNote: 'F' } })).status, 409);
    const stats = (await request('/api/stats', { cookie: alice })).data;
    assert.equal(stats.gamesPlayed, 5); assert.equal(stats.singleCorrect, 5);
    assert.equal(stats.groups.single_assisted.attempts, 5);
    assert.equal((await request('/api/stats?userKey=alice', { cookie: bob })).data.gamesPlayed, 0);
    assert.equal((await request('/api/leaderboard')).data[0].name, 'Alice');
    for (const body of [{}, { ...base, targetNote: '__proto__' }, { ...base, mode: 'bad' }, { ...base, targetOctave: 9 },
      { ...base, responseTimeMs: -1 }, { ...base, requestId: 'bad' }, { ...base, usedReferenceC: 'false' }]) {
      assert.equal((await request('/api/attempts', { method: 'POST', cookie: alice, body })).status, 400);
    }
    fail = true;
    assert.equal((await request('/api/attempts', { method: 'POST', cookie: alice, body: { ...base, requestId: randomUUID() } })).status, 503);
    fail = false;
    assert.equal((await request('/api/stats', { cookie: alice })).data.gamesPlayed, 5);
    const token = alice.slice('authToken='.length);
    assert.equal(sessions.has(token), false);
    assert.equal(sessions.get(createHash('sha256').update(token).digest('hex')).userKey, 'alice');
    assert.equal((await request('/api/auth/logout', { method: 'DELETE', cookie: alice })).status, 204);
    assert.equal((await request('/api/stats', { cookie: alice })).status, 401);
  } finally { delete app.locals.websocketServer; await new Promise(resolve => server.close(resolve)); }
});
