const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { connectDatabase, getDatabaseClient, closeDatabase } = require('./database');
const { createScorecardStore } = require('./scorecardStore');
const { migrateScorecards } = require('./scorecardMigration');

// Opt-in: uses a fresh, randomly named test database. Never modifies pitch_royale.
test('real MongoDB migration, concurrent saves, deduplication, and transaction rollback',
  { skip: process.env.RUN_SCORECARD_MONGO_TESTS !== '1', timeout: 120000 }, async () => {
    await connectDatabase().catch(async error => { await closeDatabase(); throw error; });
    const client = getDatabaseClient();
    const name = `pitch_royale_scorecard_test_${randomUUID().replaceAll('-', '')}`;
    const db = client.db(name);
    const base = { userKey: 'alice', username: 'Alice', mode: 'single', targetNote: 'C',
      guessedNote: 'C', targetOctave: 4, responseTimeMs: 800, timestamp: '2026-12-05T12:00:00.000Z' };
    try {
      await db.collection('attempts').insertOne({ ...base, isCorrect: true });
      await migrateScorecards(db, client);
      assert.equal(await db.collection('playerScorecards').countDocuments(), 0);
      await migrateScorecards(db, client, { apply: true });
      const store = createScorecardStore(db, client);
      const repeated = { ...base, requestId: randomUUID(), usedReferenceC: true };
      const results = await Promise.all(Array.from({ length: 8 }, () => store.saveAttempt(repeated)));
      assert.equal(results.filter(r => !r.duplicate).length, 1);
      assert.equal(await db.collection('attempts').countDocuments(), 2);
      await Promise.all(Array.from({ length: 8 }, () => store.saveAttempt({ ...base, requestId: randomUUID() })));
      assert.equal((await db.collection('playerScorecards').findOne({ _id: 'alice' })).attempts, 10);
      await migrateScorecards(db, client); // Compare stored cards against actual history.
      const fail = { ...base, requestId: randomUUID(), timestamp: '2026-12-06T00:00:00.000Z' };
      // Force the daily write to fail after the raw answer and player writes.
      await db.command({ collMod: 'dailyScorecards', validator: { $jsonSchema: { required: ['forcedFailure'] } }, validationLevel: 'strict' });
      await assert.rejects(store.saveAttempt(fail));
      assert.equal(await db.collection('attempts').countDocuments(), 10);
      assert.equal((await db.collection('playerScorecards').findOne({ _id: 'alice' })).attempts, 10);
      await db.command({ collMod: 'dailyScorecards', validator: {} });
      await store.saveAttempt(fail);
      assert.equal((await db.collection('playerScorecards').findOne({ _id: 'alice' })).attempts, 11);
      await migrateScorecards(db, client);
    } finally {
      assert.match(name, /^pitch_royale_scorecard_test_[a-f0-9]{32}$/);
      try { await db.dropDatabase(); } finally { await closeDatabase(); }
    }
  });
