const assert = require('node:assert/strict');
const { calculateProfile } = require('./telemetry');
const { SCORECARD_VERSION, buildScorecards } = require('./scorecards');
const { createScorecardStore } = require('./scorecardStore');

// Run with all app writers stopped. Deployment applies this before starting the service.
// A ready marker avoids scanning history again on subsequent deployments.
async function migrateScorecards(database, client, { apply = false } = {}) {
  const metadata = database.collection('scorecardMetadata');
  const marker = await metadata.findOne({ _id: 'scorecards' });
  if (marker && marker.version !== SCORECARD_VERSION) {
    throw new Error('Unsupported scorecard schema version.');
  }
  if (marker?.ready === true && marker.storage === 'summaries') {
    if (!apply) await verifyStoredScorecards(database);
    return { alreadyReady: true, storage: 'summaries' };
  }
  if (apply) await createScorecardStore(database, client).createIndexes();
  const players = database.collection('playerScorecards');
  const days = database.collection('dailyScorecards');
  let playerCount = 0, dayCount = 0, attemptCount = 0;

  async function processPlayer(history) {
    if (!history.length) return;
    // Validate that legacy correctness agrees with the answer before rebuilding.
    for (const answer of history) {
      if (answer.isCorrect !== (answer.targetNote === answer.guessedNote)) {
        throw new Error('Saved answer correctness disagrees with its notes.');
      }
    }
    const rebuilt = await buildScorecards(history);
    const player = rebuilt.players[0];
    const legacy = calculateProfile(history);
    assert.equal(player.attempts, legacy.gamesPlayed);
    assert.equal(player.correct, legacy.singleCorrect + legacy.chordCorrect);
    assert.equal(player.bestStreak, legacy.bestStreak);
    const user = await database.collection('users').findOne({ _id: player._id }, { projection: { username: 1 } });
    if (user?.username) player.username = user.username;
    playerCount += 1;
    dayCount += rebuilt.days.length;
    attemptCount += history.length;
    // Import only bounded retry hashes from legacy records that already had IDs.
    player.recentRequests = history.filter(a => a.fingerprint && typeof a._id === 'string')
      .slice(-64).map(a => ({ id: a._id.split(':').at(-1), fingerprint: a.fingerprint, timestamp: a.timestamp }));
    if (!apply) return;
    const session = client.startSession();
    try {
      await session.withTransaction(async () => {
        await players.replaceOne({ _id: player._id }, player, { session, upsert: true });
        for (let i = 0; i < rebuilt.days.length; i += 250) {
          await days.bulkWrite(rebuilt.days.slice(i, i + 250).map(day => ({
            replaceOne: { filter: { _id: day._id }, replacement: day, upsert: true }
          })), { session });
        }
      }, { writeConcern: { w: 'majority' } });
    } finally { await session.endSession(); }
  }

  // Only one player's original answers are held at a time during this one-time migration.
  const cursor = database.collection('attempts').find({}).sort({ userKey: 1, timestamp: 1, _id: 1 });
  let history = [];
  try {
    for await (const attempt of cursor) {
      if (history.length && history[0].userKey !== attempt.userKey) {
        await processPlayer(history);
        history = [];
      }
      history.push(attempt);
    }
    await processPlayer(history);
  } finally { await cursor.close(); }
  const report = { playerCount, dayCount, attemptCount };
  if (apply) {
    // Written last: an interrupted migration stays unready and is rebuilt on restart.
    await metadata.replaceOne({ _id: 'scorecards' }, {
      _id: 'scorecards', version: SCORECARD_VERSION, ready: true, storage: 'summaries',
      completedAt: new Date().toISOString(), ...report
    }, { upsert: true });
  }
  return { applied: apply, ...report };
}

async function assertScorecardsReady(database) {
  const marker = await database.collection('scorecardMetadata').findOne({ _id: 'scorecards' });
  if (marker?.version !== SCORECARD_VERSION || marker.ready !== true || marker.storage !== 'summaries') {
    throw new Error('Scorecards are not initialized. Stop app writers and run node service/migrateScorecards.js --apply.');
  }
}

// Without raw answers, verification checks consistency inside/between summaries.
async function verifyStoredScorecards(database) {
  const totals = new Map();
  const cursor = database.collection('dailyScorecards').find({});
  try {
    for await (const day of cursor) {
      let attempts = 0, correct = 0;
      for (const group of Object.values(day.groups)) {
        let noteAttempts = 0, noteCorrect = 0;
        for (const note of Object.values(group.notes)) {
          assert.ok(Number.isInteger(note.attempts) && note.attempts >= 0);
          assert.ok(Number.isInteger(note.correct) && note.correct >= 0 && note.correct <= note.attempts);
          assert.ok(Object.values(note.mistakes).every(count => Number.isInteger(count) && count >= 0));
          assert.equal(Object.values(note.mistakes).reduce((n, count) => n + count, 0), note.attempts - note.correct);
          noteAttempts += note.attempts; noteCorrect += note.correct;
        }
        assert.equal(group.attempts, noteAttempts); assert.equal(group.correct, noteCorrect);
        attempts += group.attempts; correct += group.correct;
      }
      assert.equal(day.attempts, attempts); assert.equal(day.correct, correct);
      const total = totals.get(day.userKey) ?? { attempts: 0, correct: 0 };
      total.attempts += attempts; total.correct += correct;
      totals.set(day.userKey, total);
    }
  } finally { await cursor.close(); }
  const players = database.collection('playerScorecards').find({});
  try {
    for await (const player of players) {
      const total = totals.get(player._id) ?? { attempts: 0, correct: 0 };
      assert.equal(player.attempts, total.attempts); assert.equal(player.correct, total.correct);
      assert.ok(player.currentStreak >= 0 && player.bestStreak >= player.currentStreak && player.bestStreak <= player.correct);
      totals.delete(player._id);
    }
  } finally { await players.close(); }
  assert.equal(totals.size, 0, 'Daily cards must have a player card.');
}

module.exports = { migrateScorecards, assertScorecardsReady };
