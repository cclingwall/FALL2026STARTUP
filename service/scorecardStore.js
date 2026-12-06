const { createHash } = require('node:crypto');
const { SCORECARD_VERSION, validateAttempt, emptyPlayer, emptyDay, addAttempt } = require('./scorecards');

// Collection access is injected so the calculation and transaction behavior can be tested.
// Activate this store only after historical scorecards have been backfilled.
function createScorecardStore(database, client) {
  const attempts = database.collection('attempts');
  const players = database.collection('playerScorecards');
  const days = database.collection('dailyScorecards');

  async function createIndexes() {
    await attempts.createIndex({ userKey: 1, timestamp: 1, _id: 1 });
    await days.createIndex({ userKey: 1, date: 1 });
    await players.createIndex({ bestStreak: -1, username: 1 });
  }

  async function saveAttempt({ userKey, username, requestId, ...input }) {
    if (typeof userKey !== 'string' || !/^[a-z0-9_]{3,30}$/.test(userKey)
      || typeof username !== 'string' || !username
      || typeof requestId !== 'string' || !/^[a-zA-Z0-9_-]{16,80}$/.test(requestId)) {
      throw new Error('Invalid scorecard identity or request ID.');
    }
    validateAttempt(input);
    const { mode, targetNote, guessedNote, targetOctave, responseTimeMs, timestamp, usedReferenceC } = input;
    // Deliberately omit server time: a network retry may receive a new timestamp.
    const values = { mode, targetNote, guessedNote, targetOctave, responseTimeMs,
      ...(usedReferenceC !== undefined && { usedReferenceC }) };
    const fingerprint = createHash('sha256').update(JSON.stringify(values)).digest('hex');
    const id = `scorecard:${userKey}:${requestId}`;
    const session = client.startSession();
    try {
      for (let retry = 0; ; retry += 1) {
        try {
          return await session.withTransaction(async () => {
            const existing = await attempts.findOne({ _id: id }, { session });
            if (existing) {
              if (existing.fingerprint !== fingerprint) {
                throw Object.assign(new Error('Request ID already used for another answer.'), { status: 409 });
              }
              return { duplicate: true, timestamp: existing.timestamp, player: await players.findOne({ _id: userKey }, { session }) };
            }
            const player = await players.findOne({ _id: userKey }, { session }) ?? emptyPlayer(userKey, username);
            // Keep history order deterministic if requests share a millisecond or the clock moves back.
            const storedTimestamp = new Date(Math.max(Date.parse(timestamp),
              player.updatedAt ? Date.parse(player.updatedAt) + 1 : 0)).toISOString();
            const date = storedTimestamp.slice(0, 10);
            const day = await days.findOne({ _id: `${userKey}:${date}` }, { session }) ?? emptyDay(userKey, date);
            const next = addAttempt(player, day, { ...input, timestamp: storedTimestamp });
            next.player.username = username;
            await attempts.insertOne({ _id: id, userKey, username, ...values, timestamp: storedTimestamp,
              isCorrect: targetNote === guessedNote, fingerprint }, { session });
            await players.replaceOne({ _id: userKey }, next.player, { session, upsert: true });
            await days.replaceOne({ _id: next.day._id }, next.day, { session, upsert: true });
            return { duplicate: false, timestamp: storedTimestamp, player: next.player };
          }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
        } catch (error) {
          // Concurrent first saves can race on an upsert or the request ID.
          // A duplicate-key abort is safe to retry as a new transaction.
          if (error.code !== 11000 || retry >= 2) throw error;
        }
      }
    } finally {
      await session.endSession();
    }
  }

  return { createIndexes, saveAttempt, version: SCORECARD_VERSION };
}

module.exports = { createScorecardStore };
