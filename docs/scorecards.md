# Summary-only scorecards

## Stored data

New answers are not saved as individual MongoDB documents. Each answer atomically updates two records:

- `playerScorecards`: lifetime counts, current/best streak, best-streak date, and bounded retry metadata.
- `dailyScorecards`: one UTC-day record per player with note/chord totals and note-confusion counts, separated into assisted/unassisted/unknown reference-use groups.

Daily documents contain counters rather than arrays of answers. Their size is bounded by the supported notes and groups. The number of daily records grows with days practiced. Retry metadata contains only the most recent 64 IDs, fingerprints, and timestamps inside the player record; it does not retain note names, guesses, or response times for those requests.

## Reads

Personal stats and coach context read at most 30 daily documents per user (the current UTC day and preceding 29 days), using the player/date index. The API reports lifetime counts separately from recent accuracy. The coach receives merged recent note/group counts, without daily duplicates or retry metadata. It runs only on request. Rankings read the top 25 player cards using the best-streak index and return only public ranking fields.

The progress page renders daily accuracy from this response with note/chord and reference-use filters. Gaps indicate no practice; a day selector exposes exact counts. The period percentage uses total correct divided by total answers. Filters and day selection are local and do not issue additional requests.

## Reliable saves

The browser assigns one request ID to an answer and retries once on a network error or HTTP 503 using the same payload. The server checks the recent retry list inside the same transaction that updates both summaries. Repeated IDs in that list do not increment counts or rebroadcast milestones; conflicting payload reuse returns HTTP 409.

Retry detection is bounded to the most recent 64 accepted requests per player. Replaying older evicted requests is unsupported and may count again. The application only retries the immediate save once; it does not provide an old-answer replay feature. Keeping deduplication forever would require unbounded request records or a more complex request protocol.

## Existing history and migration

Existing `attempts` documents are read only for the initial historical conversion. They are not deleted. The deployment script stops PM2, applies migration, and then starts the new service. Stop local development servers sharing Atlas before the first migration too.

The conversion compares historical totals and streaks with the original calculation, writes player/day cards transactionally, imports existing recent request hashes where present, and writes a `storage: summaries` ready marker last. Interrupted conversions can rerun without incrementing totals. Existing raw-write scorecard deployments can be converted while their writers are stopped. Ordinary startup only checks readiness and never rebuilds automatically.

After activation, the summaries are the source of truth. Do not rebuild them from the old `attempts` collection, which will no longer contain new practice. Later applies skip the historical conversion. A read-only check after activation validates internal daily/group/note totals and their agreement with player totals; it cannot independently reconstruct new streaks or recover missing data without original answers.

## Commands

Read-only verification (pause practice for a consistent comparison):

```sh
node service/migrateScorecards.js --check
```

Explicit initial migration, only after stopping all app writers (deployment normally handles this on the server):

```sh
node service/migrateScorecards.js --apply
```

Local tests:

```sh
node --test service/game.test.cjs service/scorecards.test.cjs service/scorecardMigration.test.cjs service/gameService.test.cjs
```

Optional real MongoDB test in Git Bash:

```sh
RUN_SCORECARD_MONGO_TESTS=1 node --test service/scorecards.mongo.test.cjs
```

That test creates a fresh randomly named `pitch_royale_scorecard_test_...` database and removes only that database afterward. It checks real transactions and concurrency without changing production records. It requires database-create/manage permission. Local tests use transactional doubles; actual Atlas checks could not run here because the connection timed out. Bash could not launch in the assistant environment, so the full deployment dry run is also pending. Runtime archive contents are checked separately.
