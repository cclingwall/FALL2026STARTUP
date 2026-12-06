# Scorecards: first checkpoint

This commit adds the calculations and a transactional storage helper. It does not activate them in the API, migrate MongoDB, create indexes on the live database, or change the chart. The existing endpoints continue to work as before.

## Small records

- `playerScorecards`: one record per player with lifetime attempts/correct, current/best streak, first date of the best streak, and display name.
- `dailyScorecards`: one record per player per UTC day, with total attempts/correct and per-note counts and confusions. Groups distinguish single notes/chords and assisted/unassisted/unknown reference use.
- `attempts`: retain individual answers as the source of truth.

Daily documents contain counts, not arrays of answers. There are only 12 pitch classes and six mode/reference combinations. More practice increases counts rather than adding another entry for each answer. The number of daily records grows with days practiced; chart/coach queries will read a bounded date range.

An unassisted flag means the reference was not detected during that question. It does not prove perfect pitch. Old answers without a reference flag belong to unknown. Current browser attempts have a local reference flag that is not yet sent to the API; forwarding and validating it is part of activation.

## Reliable writes

`createScorecardStore(database, client)` exposes `saveAttempt` and `createIndexes`. The caller must supply session-derived identity, validated answer fields, a server timestamp, and a stable request ID generated once per answer. A retry must reuse that ID.

The save helper writes the original answer, player card, and daily card in a MongoDB transaction. All three commit or all three roll back. The original answer's deterministic ID prevents double-counting a repeated request. Reusing an ID for different answer values fails. Transaction callbacks have no WebSocket or AI side effects; those belong after commit, and duplicate responses must not broadcast milestones again.

Transactions serialize conflicting player-card writes through MongoDB's conflict handling. A bounded retry also handles duplicate-key races during initial upserts. Real MongoDB concurrency and rollback checks are required before activation; local tests use a transaction simulator.

## Historical rebuild

`buildScorecards(cursor)` accepts an async stream sorted by `{ timestamp: 1, _id: 1 }`, matching existing history order. It produces scorecards without writing to the database. It retains summary records in memory and never needs a second array of raw attempts. For this app, day boundaries are UTC, so results do not shift when the browser changes timezone.

## Next checkpoint: activation

1. Add a read-only historical verification command using the real database. Compare player totals and streaks with the existing calculation, and daily totals with the original answers.
2. Coordinate the backfill and new save path so no answers are missed or counted twice. Preserve existing raw history. Do not backfill while old writes can continue unchecked.
3. Connect stable browser request IDs and reference flags, and use the store for new saves. Run real MongoDB transaction/concurrent-request tests. Add the provided indexes.
4. Switch chart/coach reads to bounded daily summaries and leaderboard reads to player cards. Existing full-history reads remain until that cutover.

## Local checks

```sh
node --test service/scorecards.test.cjs service/game.test.cjs
```

Tests compare generated histories against the current implementation and cover UTC boundaries, modes, unknown reference use, note-confusion counts, streak dates, repeated requests, conflicting reuse, rollback, and transaction retries. These tests do not connect to Atlas.
