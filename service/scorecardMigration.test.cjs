const { test } = require('node:test');
const assert = require('node:assert/strict');
const { memoryDatabase } = require('./testSupport/memoryDatabase.cjs');
const { migrateScorecards, assertScorecardsReady } = require('./scorecardMigration');
const { createScorecardStore } = require('./scorecardStore');
const original = { _id: 'old-1', userKey: 'alice', username: 'alice', mode: 'single',
  targetNote: 'C', guessedNote: 'C', targetOctave: 4, responseTimeMs: 800,
  timestamp: '2026-12-05T23:59:00.000Z', isCorrect: true };
function seed(m) {
  m.docs('attempts').push(original, { ...original, _id: 'old-2', timestamp: '2026-12-06T00:00:00.000Z', guessedNote: 'F', isCorrect: false });
  m.docs('users').push({ _id: 'alice', username: 'Alice' });
}

test('check is read-only, apply verifies history, and later startups skip all history reads', async () => {
  const m = memoryDatabase();
  seed(m);
  const before = structuredClone(m.docs('attempts'));
  assert.deepEqual(await migrateScorecards(m.database, m.client), { applied: false, playerCount: 1, dayCount: 2, attemptCount: 2 });
  assert.equal(m.docs('playerScorecards').length, 0);
  assert.equal(m.docs('scorecardMetadata').length, 0);
  await migrateScorecards(m.database, m.client, { apply: true });
  assert.deepEqual(m.docs('attempts'), before);
  assert.equal(m.docs('playerScorecards')[0].username, 'Alice');
  assert.equal(m.docs('playerScorecards')[0].attempts, 2);
  assert.equal(m.docs('dailyScorecards')[0].groups.single_unknown.attempts, 1);
  const scans = m.scanCount();
  assert.deepEqual(await migrateScorecards(m.database, m.client, { apply: true }), { alreadyReady: true, storage: 'summaries' });
  assert.equal(m.scanCount(), scans);
  const store = createScorecardStore(m.database, m.client);
  await store.saveAttempt({ ...original, username: 'Alice', requestId: 'new_answer_0000001', timestamp: '2026-12-06T00:01:00Z', usedReferenceC: false });
  assert.equal(m.docs('playerScorecards')[0].attempts, 3);
  await migrateScorecards(m.database, m.client);
  m.docs('playerScorecards')[0].correct += 1;
  await assert.rejects(migrateScorecards(m.database, m.client), /Expected values/);
  assert.equal(m.docs('dailyScorecards').find(d => d.date === '2026-12-06').groups.single_unassisted.correct, 1);
});

test('interruption leaves no ready marker and rerun safely replaces partial summaries', async () => {
  let fail = true;
  const m = memoryDatabase({ beforeWrite(name) { if (fail && name === 'scorecardMetadata') throw new Error('Interrupted'); } });
  seed(m);
  await assert.rejects(migrateScorecards(m.database, m.client, { apply: true }), /Interrupted/);
  assert.equal(m.docs('scorecardMetadata').length, 0);
  fail = false;
  await migrateScorecards(m.database, m.client, { apply: true });
  assert.equal(m.docs('playerScorecards')[0].attempts, 2);
  assert.equal(m.docs('dailyScorecards').length, 2);
});

test('inconsistent history and unsupported versions prevent activation', async () => {
  const m = memoryDatabase();
  m.docs('attempts').push({ ...original, isCorrect: false });
  await assert.rejects(migrateScorecards(m.database, m.client, { apply: true }), /correctness disagrees/);
  assert.equal(m.docs('scorecardMetadata').length, 0);
  m.docs('scorecardMetadata').push({ _id: 'scorecards', version: 999, ready: true });
  await assert.rejects(migrateScorecards(m.database, m.client, { apply: true }), /Unsupported/);
});

test('ordinary startup only checks readiness and never scans raw answers', async () => {
  const m = memoryDatabase();
  await assert.rejects(assertScorecardsReady(m.database), /not initialized/);
  assert.equal(m.scanCount(), 0);
  await migrateScorecards(m.database, m.client, { apply: true });
  const scans = m.scanCount();
  await assertScorecardsReady(m.database);
  assert.equal(m.scanCount(), scans);
});

test('new saves only update summaries and keep bounded retry metadata', async () => {
  const m = memoryDatabase();
  await migrateScorecards(m.database, m.client, { apply: true });
  const store = createScorecardStore(m.database, m.client);
  for (let i = 0; i < 70; i++) {
    await store.saveAttempt({ ...original, username: 'Alice', guessedNote: i % 2 ? 'F' : 'C', requestId: `summary_only_answer_${i}` });
  }
  assert.equal(m.docs('attempts').length, 0);
  assert.equal(m.docs('playerScorecards')[0].recentRequests.length, 64);
  assert.equal(m.docs('playerScorecards')[0].attempts, 70);
  await migrateScorecards(m.database, m.client);
  const stats = await store.getStats('alice', new Date('2026-12-06T12:00:00Z'));
  assert.equal(stats.recentAttempts, 70);
  assert.equal(stats.singleCorrect, 35);
  assert.equal('recentRequests' in stats, false);
  assert.equal(stats.groups.single_unknown.notes.C.mistakes.F, 35);
  assert.equal((await store.getLeaderboard())[0].highestStreak, 1);
});

test('recent stats use exactly 30 UTC days and rankings are limited without retry metadata', async () => {
  const m = memoryDatabase();
  for (const date of ['2026-11-06', '2026-11-07', '2026-12-06', '2026-12-07']) {
    m.docs('attempts').push({ ...original, _id: date, timestamp: `${date}T12:00:00.000Z` });
  }
  await migrateScorecards(m.database, m.client, { apply: true });
  const store = createScorecardStore(m.database, m.client);
  const stats = await store.getStats('alice', new Date('2026-12-06T22:00:00Z'));
  assert.equal(stats.gamesPlayed, 4);
  assert.equal(stats.recentAttempts, 2);
  assert.deepEqual(stats.daily.map(d => d.date), ['2026-11-07', '2026-12-06']);
  assert.equal((await store.getStats('bob')).recentAttempts, 0);
  for (let i = 0; i < 40; i++) m.docs('playerScorecards').push({ _id: `player${i}`, username: `Player${i}`, bestStreak: i + 10, bestStreakDate: '2026-12-06', recentRequests: ['private'] });
  const board = await store.getLeaderboard();
  assert.equal(board.length, 25);
  assert.equal(board[0].highestStreak, 49);
  assert.deepEqual(Object.keys(board[0]).sort(), ['dateRecorded', 'highestStreak', 'name']);
});
