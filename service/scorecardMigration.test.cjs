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
  assert.deepEqual(await migrateScorecards(m.database, m.client, { apply: true }), { alreadyReady: true });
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

test('equal request timestamps preserve save order when rebuilding from raw history', async () => {
  const m = memoryDatabase();
  await migrateScorecards(m.database, m.client, { apply: true });
  const store = createScorecardStore(m.database, m.client);
  for (const [i, guessedNote] of ['C', 'F', 'C'].entries()) {
    await store.saveAttempt({ ...original, username: 'Alice', guessedNote,
      requestId: `same_clock_answer_${i}` });
  }
  const stamps = m.docs('attempts').map(a => a.timestamp);
  assert.equal(new Set(stamps).size, 3);
  await migrateScorecards(m.database, m.client);
  assert.equal(m.docs('playerScorecards')[0].bestStreak, 1);
  assert.equal(m.docs('playerScorecards')[0].currentStreak, 1);
});
