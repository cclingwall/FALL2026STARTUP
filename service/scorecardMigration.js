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
  if (apply && marker?.ready === true) return { alreadyReady: true };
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
    if (!apply) {
      if (marker?.ready === true) {
        assert.deepEqual(await players.findOne({ _id: player._id }), player);
        for (const day of rebuilt.days) assert.deepEqual(await days.findOne({ _id: day._id }), day);
      }
      return;
    }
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
      _id: 'scorecards', version: SCORECARD_VERSION, ready: true,
      completedAt: new Date().toISOString(), ...report
    }, { upsert: true });
  }
  return { applied: apply, ...report };
}

async function assertScorecardsReady(database) {
  const marker = await database.collection('scorecardMetadata').findOne({ _id: 'scorecards' });
  if (marker?.version !== SCORECARD_VERSION || marker.ready !== true) {
    throw new Error('Scorecards are not initialized. Stop app writers and run node service/migrateScorecards.js --apply.');
  }
}

module.exports = { migrateScorecards, assertScorecardsReady };
