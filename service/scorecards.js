const { pitchClasses, supportedModes, octaveNumbers } = require('./telemetry');

const SCORECARD_VERSION = 1;

function referenceGroup(value) {
  return value === true ? 'assisted' : value === false ? 'unassisted' : 'unknown';
}

function validateAttempt(attempt) {
  if (!supportedModes.includes(attempt.mode)
    || !pitchClasses.includes(attempt.targetNote)
    || !pitchClasses.includes(attempt.guessedNote)
    || !octaveNumbers.includes(attempt.targetOctave)
    || !Number.isFinite(attempt.responseTimeMs) || attempt.responseTimeMs < 0
    || typeof attempt.timestamp !== 'string'
    || !Number.isFinite(Date.parse(attempt.timestamp))
    || (attempt.usedReferenceC !== undefined && typeof attempt.usedReferenceC !== 'boolean')) {
    throw new Error('Invalid scorecard attempt.');
  }
}

function emptyPlayer(userKey, username) {
  return { _id: userKey, version: SCORECARD_VERSION, username,
    attempts: 0, correct: 0, currentStreak: 0, bestStreak: 0,
    bestStreakDate: null, updatedAt: null };
}

function emptyDay(userKey, date) {
  return { _id: `${userKey}:${date}`, version: SCORECARD_VERSION,
    userKey, date, attempts: 0, correct: 0, groups: {} };
}

// This function creates new values. Transaction retries never mutate cached inputs.
function addAttempt(player, day, attempt) {
  validateAttempt(attempt);
  const date = new Date(attempt.timestamp).toISOString().slice(0, 10);
  if (player.version !== SCORECARD_VERSION || day.version !== SCORECARD_VERSION
    || player._id !== day.userKey || day.date !== date) {
    throw new Error('Scorecard version, player, or day does not match.');
  }
  const nextPlayer = structuredClone(player);
  const nextDay = structuredClone(day);
  // Derive correctness rather than trusting a supplied isCorrect field.
  const isCorrect = attempt.targetNote === attempt.guessedNote;
  nextPlayer.attempts += 1;
  nextPlayer.correct += Number(isCorrect);
  nextPlayer.currentStreak = isCorrect ? nextPlayer.currentStreak + 1 : 0;
  if (nextPlayer.currentStreak > nextPlayer.bestStreak) {
    nextPlayer.bestStreak = nextPlayer.currentStreak;
    nextPlayer.bestStreakDate = date;
  }
  nextPlayer.updatedAt = attempt.timestamp;
  nextDay.attempts += 1;
  nextDay.correct += Number(isCorrect);
  const groupKey = `${attempt.mode}_${referenceGroup(attempt.usedReferenceC)}`;
  const group = nextDay.groups[groupKey] ??= { attempts: 0, correct: 0, notes: {} };
  group.attempts += 1;
  group.correct += Number(isCorrect);
  const note = group.notes[attempt.targetNote] ??= { attempts: 0, correct: 0, mistakes: {} };
  note.attempts += 1;
  note.correct += Number(isCorrect);
  if (!isCorrect) {
    note.mistakes[attempt.guessedNote] = (note.mistakes[attempt.guessedNote] || 0) + 1;
  }
  return { player: nextPlayer, day: nextDay };
}

// Input must use the same timestamp/_id order as the existing history calculation.
// Only scorecards are retained in memory, rather than a second copy of raw answers.
async function buildScorecards(attempts) {
  const players = new Map();
  const days = new Map();
  for await (const attempt of attempts) {
    validateAttempt(attempt);
    const { userKey, username } = attempt;
    if (typeof userKey !== 'string' || !/^[a-z0-9_]{3,30}$/.test(userKey)) {
      throw new Error('Invalid saved player key.');
    }
    const date = new Date(attempt.timestamp).toISOString().slice(0, 10);
    const player = players.get(userKey) ?? emptyPlayer(userKey, username ?? userKey);
    const day = days.get(`${userKey}:${date}`) ?? emptyDay(userKey, date);
    const next = addAttempt(player, day, attempt);
    if (username) next.player.username = username;
    players.set(userKey, next.player);
    days.set(next.day._id, next.day);
  }
  return { players: [...players.values()], days: [...days.values()] };
}

module.exports = { SCORECARD_VERSION, referenceGroup, validateAttempt, emptyPlayer, emptyDay, addAttempt, buildScorecards };
