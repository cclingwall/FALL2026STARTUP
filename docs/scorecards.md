# Daily scorecards and reliable saves

## What now runs

The deployment script stops the old PM2 process, prepares scorecards if the version-1 ready marker is absent, and then starts the new service. Stop any local development server sharing Atlas before the first deployment. Do not run another app instance or the old backend while migration runs. The existing deployment uses one PM2 process.

For the initial rebuild, answers are streamed in player/timestamp/ID order, holding one player's history at a time. Totals and best streaks are compared against the existing `calculateProfile` function. Account display names are restored from users. Original answers are never rewritten or deleted. Earlier records with no reference flag stay unknown.

Each player's rebuilt cards commit in one transaction. A global ready marker is written only after every player succeeds. If migration fails, deployment stops before starting the service. Re-running apply replaces partial cards instead of incrementing them. Ordinary service startup only checks the ready marker and never rebuilds history. If migration has not completed, startup refuses to open its port. Later deployments skip the rebuild when the ready marker exists.

## Normal saves

The browser creates one request ID per answer and sends the reference-use flag. It automatically retries once after a network error or HTTP 503, using the identical ID and payload. Validation, authentication, and conflict errors are not retried. Older browser versions can still submit without an ID, but those requests cannot be deduplicated across network retries.

`POST /api/attempts` uses session identity and a server timestamp. The original answer, daily card, and player streak card commit together. A repeated ID returns HTTP 200 without incrementing counts; reusing it for a different answer returns HTTP 409. New saves return HTTP 201. The save response includes `profile.gamesPlayed` and `profile.bestStreak`, rather than recalculating a full profile.

Per-player server queues preserve save order. Transaction conflict handling covers competing writes. Saved timestamps advance by at least one millisecond per player to keep raw-history ordering deterministic even when two requests share a timestamp. WebSocket milestones run after commit, use the persisted current streak, and skip duplicate saves.

## Collections and indexes

- `attempts`: original answers, indexed by `{ userKey: 1, timestamp: 1, _id: 1 }`. New answers use a deterministic ID scoped to the player and request.
- `playerScorecards`: lifetime counts and current/best streak, indexed by best streak and username.
- `dailyScorecards`: UTC daily totals, note counts and confusions grouped by notes/chords and assisted/unassisted/unknown, indexed by player and date.
- `scorecardMetadata`: the schema version and migration-ready marker.

The number of notes/confusions inside a daily card is bounded. The number of daily cards grows with days practiced. Unassisted means the reference was not detected during that question; it does not establish perfect pitch.

## Read-only verification

From the repository with its local `service/dbConfig.json` configured:

```sh
node service/migrateScorecards.js --check
```

Before activation this validates the proposed rebuild against existing metrics and reports counts. After activation it also compares rebuilt cards with stored cards. It never writes or creates indexes. Run it while practice is paused to avoid comparing snapshots from different moments.

Deployment normally applies the migration after stopping PM2. For an explicit local or server apply, stop every app writer sharing that database first:

```sh
node service/migrateScorecards.js --apply
```

Apply skips when the ready marker already exists. It is not a repair command for a previously activated database modified by old code.

## Tests

```sh
node --test service/game.test.cjs service/scorecards.test.cjs service/scorecardMigration.test.cjs service/gameService.test.cjs
```

Local tests exercise the API with transactional doubles, historical comparisons, failed saves, migration interruption/rerun, retries, unknown reference use, and duplicate milestone prevention.

For real transaction/concurrency checks in Git Bash:

```sh
RUN_SCORECARD_MONGO_TESTS=1 node --test service/scorecards.mongo.test.cjs
```

The opt-in test connects using the configured cluster, creates a fresh randomly named `pitch_royale_scorecard_test_...` database, and deletes only that test database afterward. It verifies concurrent saves, migration, repeat requests, and actual rollback after a forced validation failure. It needs permission to create/manage that separate test database. Production `pitch_royale` records are not modified by this test.

This implementation's local tests and build pass. Atlas verification could not complete in the assistant environment because the connection timed out; the opt-in MongoDB test remains unrun here. Runtime archive contents were verified. Bash could not launch in the assistant Windows environment, so the complete `bash scripts/deployService.sh -n` dry run is also pending.

## Next step

The normal answer-save path no longer reads full history. The current `/api/stats`, `/api/coach`, and `/api/leaderboard` reads still do. Connecting the chart and recent coaching to bounded daily queries, and rankings to player records, is the next checkpoint. Explore mode follows that.
