const { createHash } = require('node:crypto');
const { SCORECARD_VERSION, validateAttempt, emptyPlayer, emptyDay, addAttempt } = require('./scorecards');

// Collection access is injected so the calculation and transaction behavior can be tested.
// Activate this store only after historical scorecards have been backfilled.
function createScorecardStore(database, client) {
  const players = database.collection('playerScorecards');
  const days = database.collection('dailyScorecards');

  async function createIndexes() {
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
    const id = requestId;
    const session = client.startSession();
    try {
      for (let retry = 0; ; retry += 1) {
        try {
          return await session.withTransaction(async () => {
            const player = await players.findOne({ _id: userKey }, { session }) ?? emptyPlayer(userKey, username);
            const existing = (player.recentRequests ?? []).find(request => request.id === id);
            if (existing) {
              if (existing.fingerprint !== fingerprint) {
                throw Object.assign(new Error('Request ID already used for another answer.'), { status: 409 });
              }
              return { duplicate: true, timestamp: existing.timestamp, player };
            }
            // Keep history order deterministic if requests share a millisecond or the clock moves back.
            const storedTimestamp = new Date(Math.max(Date.parse(timestamp),
              player.updatedAt ? Date.parse(player.updatedAt) + 1 : 0)).toISOString();
            const date = storedTimestamp.slice(0, 10);
            const day = await days.findOne({ _id: `${userKey}:${date}` }, { session }) ?? emptyDay(userKey, date);
            const next = addAttempt(player, day, { ...input, timestamp: storedTimestamp });
            next.player.username = username;
            // Bounded retry metadata, with no individual notes or answers stored.
            next.player.recentRequests = [...(player.recentRequests ?? []),
              { id, fingerprint, timestamp: storedTimestamp }].slice(-64);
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

  async function getStats(userKey, now = new Date()) {
    const end = now.toISOString().slice(0, 10);
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - 29 * 86400000).toISOString().slice(0, 10);
    const player = await players.findOne({ _id: userKey }, { projection: { attempts: 1, bestStreak: 1 } });
    const daily = await days.find({ userKey, date: { $gte: start, $lte: end } })
      .sort({ date: 1 }).limit(30).toArray();
    const profile = { gamesPlayed: player?.attempts ?? 0, bestStreak: player?.bestStreak ?? 0,
      singleTotal: 0, singleCorrect: 0, chordTotal: 0, chordCorrect: 0,
      recentAttempts: 0, period: { start, end, days: 30 }, groups: {}, daily: [] };
    for (const day of daily) {
      profile.recentAttempts += day.attempts;
      profile.daily.push({ date: day.date, attempts: day.attempts, correct: day.correct,
        groups: Object.fromEntries(Object.entries(day.groups).map(([key, group]) =>
          [key, { attempts: group.attempts, correct: group.correct }])) });
      for (const [key, group] of Object.entries(day.groups)) {
        const chord = key.startsWith('chords_');
        profile[chord ? 'chordTotal' : 'singleTotal'] += group.attempts;
        profile[chord ? 'chordCorrect' : 'singleCorrect'] += group.correct;
        const total = profile.groups[key] ??= { attempts: 0, correct: 0, notes: {} };
        total.attempts += group.attempts;
        total.correct += group.correct;
        for (const [name, note] of Object.entries(group.notes)) {
          const target = total.notes[name] ??= { attempts: 0, correct: 0, mistakes: {} };
          target.attempts += note.attempts;
          target.correct += note.correct;
          for (const [guess, count] of Object.entries(note.mistakes)) target.mistakes[guess] = (target.mistakes[guess] || 0) + count;
        }
      }
    }
    return profile;
  }

  async function getLeaderboard() {
    const rows = await players.find({ bestStreak: { $gt: 0 } })
      .sort({ bestStreak: -1, username: 1 }).limit(25)
      .project({ username: 1, bestStreak: 1, bestStreakDate: 1 }).toArray();
    return rows.map(row => ({ name: row.username, highestStreak: row.bestStreak, dateRecorded: row.bestStreakDate }));
  }

  return { createIndexes, saveAttempt, getStats, getLeaderboard, version: SCORECARD_VERSION };
}

module.exports = { createScorecardStore };
