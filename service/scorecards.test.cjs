const { test } = require('node:test');
const assert = require('node:assert/strict');
const { calculateProfile, pitchClasses } = require('./telemetry');
const { emptyPlayer, emptyDay, addAttempt, buildScorecards } = require('./scorecards');
const { createScorecardStore } = require('./scorecardStore');

const base = { mode: 'single', targetNote: 'C', guessedNote: 'C', targetOctave: 4,
  responseTimeMs: 800, timestamp: '2026-12-05T23:59:00.000Z' };

test('daily and player totals match existing calculations across years and players', async () => {
  const attempts = Array.from({ length: 5000 }, (_, i) => {
    const targetNote = pitchClasses[i % 12];
    const guessedNote = i % 4 ? targetNote : pitchClasses[(i + 1) % 12];
    return { ...base, userKey: i % 3 ? 'alice' : 'bob', username: i % 3 ? 'Alice' : 'Bob',
      mode: i % 2 ? 'single' : 'chords', targetOctave: 3 + i % 3,
      targetNote, guessedNote, isCorrect: targetNote === guessedNote,
      timestamp: new Date(Date.UTC(2020, 0, 1) + i * 86400000).toISOString(),
      ...(i % 3 ? { usedReferenceC: i % 3 === 1 } : {}) };
  });
  const { players, days } = await buildScorecards(attempts);
  for (const player of players) {
    const history = attempts.filter(a => a.userKey === player._id);
    const old = calculateProfile(history);
    assert.equal(player.attempts, old.gamesPlayed);
    assert.equal(player.correct, old.singleCorrect + old.chordCorrect);
    assert.equal(player.bestStreak, old.bestStreak);
    const playerDays = days.filter(d => d.userKey === player._id);
    assert.equal(playerDays.reduce((sum, d) => sum + d.attempts, 0), old.gamesPlayed);
    for (const note of pitchClasses) {
      const noteTotals = playerDays.flatMap(d => Object.values(d.groups)).map(g => g.notes[note]).filter(Boolean);
      assert.equal(noteTotals.reduce((sum, n) => sum + n.attempts, 0), old.noteStats[note].attempts);
      assert.equal(noteTotals.reduce((sum, n) => sum + n.correct, 0), old.noteStats[note].correct);
      for (const guess of pitchClasses) {
        assert.equal(noteTotals.reduce((sum, n) => sum + (n.mistakes[guess] || 0), 0),
          history.filter(a => a.targetNote === note && a.guessedNote === guess && !a.isCorrect).length);
      }
    }
    let streak = 0, best = 0, firstBestDate = null;
    for (const answer of history) {
      streak = answer.isCorrect ? streak + 1 : 0;
      if (streak > best) { best = streak; firstBestDate = answer.timestamp.slice(0, 10); }
    }
    assert.equal(player.bestStreakDate, firstBestDate);
    assert.equal(player.currentStreak, streak);
  }
});

test('UTC days, assistance, modes, correctness, streak dates and immutable inputs', async () => {
  let player = emptyPlayer('alice', 'Alice');
  let day = emptyDay('alice', '2026-12-05');
  const before = structuredClone({ player, day });
  const first = addAttempt(player, day, { ...base, isCorrect: false });
  assert.deepEqual({ player, day }, before);
  assert.equal(first.player.correct, 1);
  assert.equal(first.day.groups.single_unknown.attempts, 1);
  player = first.player;
  const midnight = { ...base, timestamp: '2026-12-06T01:00:00+01:00', usedReferenceC: false };
  const next = addAttempt(player, emptyDay('alice', '2026-12-06'), midnight);
  assert.equal(next.player.currentStreak, 2);
  assert.equal(next.player.bestStreakDate, '2026-12-06');
  assert.equal(next.day.groups.single_unassisted.attempts, 1);
  const wrong = addAttempt(next.player, next.day, { ...midnight, mode: 'chords', guessedNote: 'F', usedReferenceC: true });
  assert.equal(wrong.player.currentStreak, 0);
  assert.equal(wrong.player.bestStreak, 2);
  assert.equal(wrong.day.groups.chords_assisted.notes.C.mistakes.F, 1);
  const tie = addAttempt(wrong.player, wrong.day, midnight);
  const tied = addAttempt(tie.player, tie.day, midnight);
  assert.equal(tied.player.bestStreakDate, '2026-12-06');
  assert.throws(() => addAttempt(player, day, { ...base, guessedNote: '__proto__' }));
  assert.throws(() => addAttempt(player, day, { ...base, usedReferenceC: 'false' }));
  assert.throws(() => addAttempt(player, day, { ...base, timestamp: 'bad' }));
  assert.throws(() => addAttempt(player, emptyDay('bob', day.date), base));
  assert.deepEqual(await buildScorecards([]), { players: [], days: [] });
});

// Transaction harness models atomic commit/rollback and verifies session propagation.
// Real MongoDB transactions are a separate integration check before activation.
function harness() {
  let committed = new Map();
  let failCollection;
  let retryCallback = false;
  let ended = 0;
  let duplicateOnce = false;
  const client = { startSession() {
    const session = {
      draft: null,
      async withTransaction(callback) {
        for (let i = 0; ; i++) {
          session.draft = structuredClone(committed);
          try {
            const result = await callback();
            if (retryCallback && i === 0) continue;
            committed = session.draft;
            return result;
          } finally { session.draft = null; }
        }
      },
      async endSession() { ended++; }
    };
    return session;
  }};
  const database = { collection(name) {
    function records(options) {
      assert.ok(options.session.draft, 'every database operation must participate in the transaction');
      const draft = options.session.draft;
      if (!draft.has(name)) draft.set(name, new Map());
      return draft.get(name);
    }
    return {
      async findOne(filter, options) { return structuredClone(records(options).get(filter._id) ?? null); },
      async insertOne(doc, options) {
        const data = records(options);
        if (failCollection === name) throw new Error('Injected write failure');
        if (data.has(doc._id)) throw Object.assign(new Error('Duplicate'), { code: 11000 });
        data.set(doc._id, structuredClone(doc));
      },
      async replaceOne(filter, doc, options) {
        const data = records(options);
        if (failCollection === name) throw new Error('Injected write failure');
        if (duplicateOnce) {
          duplicateOnce = false;
          throw Object.assign(new Error('Concurrent upsert'), { code: 11000 });
        }
        data.set(filter._id, structuredClone(doc));
      }
    };
  }};
  return { store: createScorecardStore(database, client),
    docs: name => [...(committed.get(name)?.values() ?? [])],
    fail: name => { failCollection = name; },
    retry: () => { retryCallback = true; },
    duplicateOnce: () => { duplicateOnce = true; }, ended: () => ended };
}
const request = { ...base, userKey: 'alice', username: 'Alice', requestId: 'answer_0000000001' };

test('same request is counted once, conflicting reuse fails, and users stay isolated', async () => {
  const h = harness();
  assert.equal((await h.store.saveAttempt(request)).duplicate, false);
  assert.equal((await h.store.saveAttempt({ ...request, timestamp: '2026-12-06T00:00:00Z' })).duplicate, true);
  assert.equal(h.docs('attempts').length, 1);
  assert.equal(h.docs('dailyScorecards').length, 1);
  assert.equal(h.docs('playerScorecards')[0].attempts, 1);
  await assert.rejects(h.store.saveAttempt({ ...request, guessedNote: 'F' }), { status: 409 });
  await h.store.saveAttempt({ ...request, userKey: 'bob', username: 'Bob' });
  assert.equal(h.docs('attempts').length, 2);
  assert.equal(h.docs('playerScorecards').length, 2);
  assert.equal(h.ended(), 4);
});

test('failed writes roll back all three records, and a later retry succeeds', async () => {
  for (const collection of ['attempts', 'playerScorecards', 'dailyScorecards']) {
    const h = harness();
    h.fail(collection);
    await assert.rejects(h.store.saveAttempt(request), /Injected write failure/);
    for (const name of ['attempts', 'playerScorecards', 'dailyScorecards']) assert.equal(h.docs(name).length, 0);
    h.fail(null);
    await h.store.saveAttempt(request);
    assert.equal(h.docs('playerScorecards')[0].attempts, 1);
    assert.equal(h.ended(), 2);
  }
});

test('a retried transaction callback does not double-count', async () => {
  const h = harness();
  h.retry();
  await h.store.saveAttempt(request);
  assert.equal(h.docs('attempts').length, 1);
  assert.equal(h.docs('playerScorecards')[0].attempts, 1);
  assert.equal(h.docs('dailyScorecards')[0].attempts, 1);
});

test('duplicate-key race retries the aborted transaction without losing the answer', async () => {
  const h = harness();
  h.duplicateOnce();
  await h.store.saveAttempt(request);
  assert.equal(h.docs('attempts').length, 1);
  assert.equal(h.docs('playerScorecards')[0].attempts, 1);
  assert.equal(h.docs('dailyScorecards')[0].attempts, 1);
});
