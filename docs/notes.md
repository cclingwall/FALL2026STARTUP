# CS 260 Notes

This file represents what I have learned about web programming.
I love Web Programming!

- [My startup](https://startup.curtislingwall.click)
- [My simon](https://simon.curtislingwall.click)

## Helpful links

- [Course instruction](https://github.com/webprogramming260)
- [Canvas](https://byu.instructure.com)
- [MDN](https://developer.mozilla.org)

## AWS

Interesting things I have learned about AWS

## HTML

Interesting things I have learned about HTML

## React

React lets the application describe its interface as components. Each component receives props from its parent and renders from the current state.

### Pitch Royale components

- `App` in `src/app.jsx` owns the shared username and the main routes.
- `Home` in `src/home/home.jsx` contains the username form, rotating hero content, and local music trivia.
- `Play` in `src/play/play.jsx` assembles the game controls, piano keyboard, feedback, and activity feed.
- `PianoKeyboard` in `src/play/PianoKeyboard.jsx` renders seven white natural-note keys and five black sharp/flat keys. Clicking a key reports a guess to the game session.
- `Scores` in `src/scores/scores.jsx` presents leaderboard and profile data and the mock AI Ear-Training Coach.

### React state and effects

- `useState` stores values that change the rendered interface: username, game mode, Hard Mode, target pitch, streak, answer feedback, activity events, loaded stats, and AI Coach output.
- `useEffect` handles work associated with rendering, such as rotating slides, adding timed simulated peer updates, and loading saved stats. Effects that start timers return cleanup functions so those timers stop when their component unmounts.
- `useGameSession` in `src/play/useGameSession.js` is a custom hook. It groups the Play page's challenge selection, timer, reference-pitch tracking, guesses, streak, and telemetry handling.
- Props and callback functions connect these pieces. For example, `Play` passes key guesses into `useGameSession`, and `App` passes the current username to `Scores`.

### Browser audio and keyboard

`src/play/sound.js` uses the Web Audio API to create oscillator tones on demand. It derives twelve pitch classes across octaves 3, 4, and 5, so single-note challenges cover C3 through B5. It can also play major or minor triads and a C4 reference tone. A short gain envelope fades tones in and out to reduce clicks.

The visual keyboard shows one octave of pitch classes, while a challenge can come from any of the three octaves. The answer checks the pitch class. Correct and incorrect guesses briefly flash green or red; the normal white and black key colors remain for hover and focus.

### Local telemetry and leaderboard

`src/utils/telemetryStorage.js` saves each attempt and updates aggregated profile data in browser `localStorage`, using the username as part of the telemetry key. The profile includes best streak, single-note and chord accuracy, average and fastest response times, common pitch-class mistakes, and accuracy by octave. Leaderboard scores are stored locally as well.

This is a browser-only prototype: data is specific to the browser and is not shared across devices or users. The username flow is not server-backed authentication, and the storage is not a database service.

### Simulated live activity

The Live Activity Feed in `src/play/play.jsx` begins with sample player messages and adds another sample message on a timer. It also adds events for a fast correct answer or a five-note streak. The feed is intentionally mocked; it does not open a WebSocket connection or receive updates from other players.

### Mock AI Ear-Training Coach

The Scores page passes the player's aggregated telemetry to a local mock coach function. It waits briefly to show a loading state, then derives coaching text from the player's reaction time, strongest interval, and areas to practice. No AI model, external endpoint, or API key is used. The async function is shaped so it can later be replaced by a backend request.

## Startup DB connection

Pitch Royale shares the Atlas cluster with Simon DB. Pitch Royale selects the
`pitch_royale` database and Simon selects `simon`. The Node driver manages a
connection pool, so the service can reuse one MongoClient across requests.

Copy `service/dbConfig.example.json` to `service/dbConfig.json` and fill in the
Atlas hostname and database user credentials. The database user needs read and
write access to `pitch_royale`, and Atlas must allow the machine's outbound IP.
The real config stays out of Git and must be provisioned separately at
`~/services/startup/service/dbConfig.json` on the deployment server.

Run `npm start` and check for the database connection message before opening
`http://localhost:4000/api/health`. Startup pings Atlas before opening port 4000.
Atlas shows the new database after its first write.

### Saving game attempts

The attempt endpoint validates the guess, takes the player identity from their
session, and writes the result to MongoDB's `attempts` collection. It waits for
MongoDB to acknowledge the write before updating the in-memory history or
returning the updated profile. A failed write returns HTTP 503 and leaves the
in-memory history alone. Stats and leaderboard still read the in-memory history
until the read paths are switched to MongoDB.

### Reading game attempts

MongoDB is now the source for player stats, the profile returned after a
guess, and the leaderboard. Sort by timestamp and then document ID so streaks
use a consistent order. New records include the display username so the
leaderboard can show it after a restart. Older records fall back to the
normalized username when no display name is available.

Accounts still live in memory at this point. Complete account persistence
before deploying these database-backed stats to production.

### Saving player accounts

The `users` collection stores each display username and a bcrypt password hash.
The lowercase username is the document ID, so MongoDB's unique ID constraint
also handles duplicate sign-ups that arrive at the same time. Login reads the
account from MongoDB and compares the submitted password with its hash.
Protected requests fetch the account identified by the session.

Accounts created with this version survive a restart. Existing in-memory
accounts are not migrated, and session cookies still require a fresh sign-in
after a restart.

### Keeping login sessions across restarts

A successful login writes the player's account ID, a SHA-256 hash of the random
cookie token, and a 24-hour expiration date to the `sessions` collection. The
browser keeps the original token. Protected routes hash it and look up a session
whose expiration date is still in the future. MongoDB's TTL index removes expired
sessions in the background. Logout deletes the session and clears the cookie.

Sessions created before this change require a fresh sign-in. New sessions
can be used after the service restarts until they expire or the player logs out.

### Authorizing player routes

The session middleware supplies the MongoDB account ID to protected routes.
Attempt submissions and private stats use that ID to decide which player owns
the data. The display username is only used as a label. The account, attempts,
and stats routes require sign-in. The leaderboard still shows public scores.

### Restoring login in the interface

The account form and session check use the same client code to handle network
failures and invalid server responses. The app treats HTTP 401 from
`/api/user/me` as signed out. If the session check fails for another reason,
Retry checks the session again without reloading the page. The account form
updates its signed-in state after successful login or logout.

### Showing saved results in the interface

The play screen uses the profile returned by the attempt endpoint to show the
total number of saved attempts. The session counter still counts practice in
the current page. The saved-stats link opens the scores screen, which loads
private stats and the public leaderboard from the service.

If the service reports that a session expired while saving or loading private
stats, React clears the shared signed-in name and shows the sign-in link.
Other service errors leave the current sign-in state intact.


### Local end-to-end verification

Ran `node --test service/game.test.cjs` and the React production build.
The API test and build passed. For the browser check, ran the frontend
and Node service locally against Atlas using two temporary accounts.

1. Registered both accounts. A wrong password returned HTTP 401 and
   showed the login error. The correct password returned HTTP 200.
2. Saved a correct guess with the first account. The attempt returned
   HTTP 201, the first account showed one saved game, and the second
   account showed zero. Both could see the public leaderboard entry.
3. Restarted the Node service and reloaded both browsers. The existing
   cookies still worked, and both players saw the same stats as before.
   Logout returned HTTP 204, cleared the signed-in state, and the account
   endpoint returned HTTP 401 until the next sign-in.

The Node inspector paused at the bcrypt password comparison during login.
The Chrome Network panel can be used to confirm the login, attempt, stats,
and logout responses. The automated browser run checked those responses
through Chrome's debugging interface.

To repeat locally, run `npm start` and `npm run dev` in separate terminals
with the Atlas config set up. Use separate browser profiles for the two
accounts so each keeps its own session cookie. Restart only the Node service
before reloading the Scores page.

### Startup WebSocket development proxy

The Vite dev server forwards `/ws` to the Node service on port 4000 with
`ws: true`. A browser can connect to the Vite origin during development, and
Vite forwards the handshake and subsequent frames to the backend.

Local verification through Vite used an in-memory database. The HTTP health
endpoint and the WebSocket handshake both worked through the proxy, and six correct
attempts delivered one `streak-milestone` event on the fifth saved guess.
In Chrome DevTools, use Network → WS and select `/ws` to inspect the handshake
and messages.

### Independent Middle C playback

The listening tool uses a native looping audio element, independent of the game audio context and question lifecycle. Sine mode plays a generated mono WAV with an integer number of cycles, avoiding a discontinuity at the loop boundary. At 48 kHz its frequency is approximately 261.630507 Hz. Piano mode reuses the attributed C4 recording.

Audio play requests are asynchronous. Turning off or changing source invalidates older requests so a stale rejection cannot switch off a newer playback request. Pause/error events update the switch, and unmount cleanup stops the audio. No audio is downloaded until the user starts the tool.

Browser verification covered both sources, source switching, playback during a completed guest round, and responsive layouts. Temporary state tests covered cancellation, failed playback, unmount cleanup, and reference-use tracking. Phone screen-lock behavior still needs real-device verification. The existing service payload does not yet persist assistance metadata.

Removed the obsolete Hard mode toggle, its state, local attempt field, styles, and round-start restriction. The independent Middle C switch is now the only control for reference playback.

### Progress page frontend preview

A daily accuracy chart needs actual dated results; a lifetime percentage cannot supply a historical trend. This layout uses an honest empty chart until daily summaries are available, without fabricated points. AI coaching still calls the existing service on demand, while customized practice remains disabled until its selection logic exists. Removed unused metric helpers and old Scores styling. Verified the production build, guest states, navigation to Play, and 390px/320px responsive layouts. Backend summary optimization remains future work.

### Scorecard calculation and storage foundation

Daily counts preserve changes in note accuracy and confusion over time without rereading every answer on normal requests after activation. Keep notes/chords and reference assisted/unassisted/unknown separate. UTC dates give stable day boundaries. Player records hold current/best streaks for future leaderboard reads.

The new storage helper uses one transaction for the answer and both summary records, with a stable per-answer request ID to avoid double-counting retries. Its tests simulate rollback and retries; real Atlas concurrency checks and historical backfill are required before activation. The API has not been switched yet.

### Scorecard save-path activation

Connect scorecard writes only after historical totals have been built. Deployment does this after stopping the old service and before starting the new one. Local development servers sharing Atlas must also be stopped during the initial migration. A ready marker written last makes interrupted migrations rerunnable; raw answers remain intact. New saves use transactions and stable request IDs, and reference use now travels to the server. A duplicate request must not rebroadcast its streak milestone.

The deployment script explicitly lists runtime files, so new service modules must be added to its archive. Automated local checks cover API saves without history reads, retry ID reuse, migration verification and interruption, and duplicate milestones. Actual Atlas verification could not complete because the connection timed out in this environment. Run the documented read-only check and opt-in disposable-database MongoDB test where Atlas is accessible. Summary-backed chart, coach, and leaderboard reads are next.

### Summary-only storage decision

Keep daily note/confusion totals and a player streak card instead of saving every new answer. Updating both in one transaction avoids partial totals. Bounded retry hashes inside the player record protect the last 64 requests without retaining their answer contents. There is no indefinite deduplication of evicted old request IDs.

Read paths now use at most 30 daily cards for stats/coaching and 25 player cards for rankings. The initial migration can import old answers, but after cutover those old records are incomplete and cannot rebuild new summaries. Verification then checks summary consistency rather than reconstructing answers. Existing history is not deleted. Local tests cover no raw-answer writes, recent-date boundaries, limited rankings, retry behavior, migration, and rollback. Live Atlas verification remains pending after a connection timeout.

### Rendering daily accuracy

Use the summary response's UTC period to position each day on a fixed 30-day axis. Missing practice is null, not zero accuracy, and line segments stop at gaps. Keep notes/chords and reference categories selectable. Period accuracy is the sum of correct answers divided by the sum of attempts; averaging daily percentages would overweight short sessions.

A native day selector makes exact values available on phones and with a keyboard. Lightweight SVG draws the lines while CSS keeps points round on narrow screens. Tested filtering, missing/zero data, date bounds, weighted counts, a no-results filter, and desktop/390px/320px layouts. Browser checks used local test fixtures only, with no fixtures shipped in the app. Production still needs migrated daily summaries.

### Simpler progress interface

Use the daily attempts/correct totals for a combined accuracy chart rather than exposing practice/reference filters. Keep the day selector, weighted period accuracy, and gaps for days without practice. Removed the unused customized-practice UI and styles, and expanded the AI coach to a full-width section. The stored note-level summaries are unchanged.
