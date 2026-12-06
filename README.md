### Pitch Royale
[Pitch Royale](https://startup.curtislingwall.click)

[My Notes](docs/notes.md)

## Running and deploying the service

See [local setup and service deployment instructions](docs/deployment.md).
Use `bash scripts/deployService.sh -n` to test and verify a deployment package
locally. The service script deploys both Express and React; the old React script
now forwards to it. See the deployment guide for the public WebSocket check.

| Method | Endpoint | Login required | Purpose |
| --- | --- | --- | --- |
| GET | /api/health | No | Service health |
| POST | /api/auth/register | No | Create account with BCrypt password hash |
| POST | /api/auth/login | No | Issue HttpOnly session cookie |
| DELETE | /api/auth/logout | No | Invalidate session and clear cookie |
| GET | /api/user/me | Yes | Current account |
| POST | /api/attempts | Yes | Validate and save a game guess to MongoDB |
| GET | /api/stats | Yes | Personal game statistics |
| GET | /api/leaderboard | No | Rankings by best streak |

MongoDB stores accounts, sessions, and signed-in game attempts. Guest practice
runs in the browser. The frontend fetches music trivia directly from
[The Trivia API](https://the-trivia-api.com/), with click-to-reveal answers.


**Pitch Royale is a web-based ear training game where you learn to identify notes and chords. When you start a round, the computer plays a sound, and you click a piano key or chord button on your screen to guess what you just heard. Getting correct answers earns you points, builds a streak, and moves your name up a leaderboard saved to your account. Pop-up feeds will show when other live players hit milestones, and show daily music trivia. Later versions will include both single and multi-player options.**

### Elevator pitch

Imagine you're at a party, relishing in all the glory that comes from being the star of the party. Then, your friend John (who has perfect pitch) walks in. Suddenly, someone in the room taps their finger on the wall. 

"What note was that?" they ask.

"D flat," John replies. 

Now, you are no longer the star of the party, John is.

Want to take it back? Try Pitch Royale.

### Design

![Design image](docs/design/Sketchup.jpeg)

![Design image](docs/design/mockupDesign.png)


```mermaid
sequenceDiagram
    actor Player
    participant Play as Play page
    participant Audio as Web Audio API
    participant Storage as Express service and MongoDB
    participant Feed as Live activity feed
    participant Scores as Scores page / mock AI Coach

    Player->>Play: Starts a note or chord challenge
    Play->>Audio: Plays randomized pitch from C3-B5
    Audio-->>Player: Plays the challenge
    Player->>Play: Selects a piano key guess
    Play->>Storage: POST /api/attempts with session cookie
    Play-->>Player: Shows answer feedback and streak
    Storage-->>Feed: Pushes a saved five-guess milestone over WebSocket
    Player->>Scores: Opens leaderboard and personal stats
    Scores->>Storage: GET /api/stats and /api/leaderboard
    Player->>Scores: Requests AI Coach analysis
    Scores-->>Player: Shows tailored mock coaching insight
```

### Key features

Piano & Sound Player - Plays randomized single notes or chords across three octaves. The user guesses with an interactive piano keyboard.

Stats & Streak Tracking - Express calculates account statistics from attempts stored in MongoDB. Registration hashes passwords with bcrypt, and login uses an HttpOnly session cookie.

Leaderboard & Notifications - Loads high streaks from the public backend leaderboard. The Play page shows live announcements when a signed-in player reaches five consecutive saved correct guesses.

Music Trivia - Fetches music questions from The Trivia API; players click to reveal the answer.

AI Breakdown - A mocked AI Ear-Training Coach generates practice advice from the player's server-loaded telemetry; it does not call an LLM service.

### Technologies

Pitch Royale uses these technologies for gameplay, account access, and data storage.

- **HTML** - HTML for the piano keys, control buttons, score displays, and navigation in the menu.
- **CSS** - Styles the app with a dark theme, piano-key feedback states, and responsive layouts for mobile and desktop.
- **React** - React components and hooks power the interactive pages, game state, and user interface updates.
- **Web Audio API** - A browser oscillator synthesizer plays single notes, major/minor chords, and reference C4 across a three-octave C3-B5 range.
- **Service** - Node.js and Express serve the React build and provide authentication, attempts, personal statistics, and leaderboard endpoints. React fetches music trivia directly from a third-party API.
- **DB/Login** - MongoDB Atlas stores attempts, accounts with bcrypt password hashes, and expiring sessions.
- **WebSocket** - The Play page listens for streak announcements on `/ws`, shows connection status, and reconnects after an interruption.


## 🚀 Specification Deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] I completed the prerequisites for this deliverable (Git commit requirement) - Project work is tracked in Git.
- [x] Proper use of Markdown - Added headings, lists, links, images, and a Mermaid diagram.
- [x] A concise and compelling elevator pitch - Introduced Pitch Royale with a short story.
- [x] Description of key features - Listed the ear-training game, stats, leaderboard, trivia, and AI breakdown.
- [x] Description of how you will use each technology including your 3rd party API and use of WebSocket - Explained planned use of HTML, CSS, React, services, MongoDB, and WebSockets.
- [x] One or more rough sketches of your application. Images must be embedded in this file using Markdown image references. - Embedded two design sketches.

## 🚀 AWS deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [X] **Rented EC2 server**
- [X] **Leased domain name** 
- [X] **Server accessible** from my domain: [https://yourdomainnamehere.click](https://yourdomainnamehere.click) - Not completed yet.

## 🚀 HTML deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [X] I completed the prerequisites for this deliverable (Simon deployed, GitHub link, Git commits) - Added the project GitHub link and committed the work.
- [X] **HTML pages** - Built the home, game, and leaderboard views.
- [X] **Proper HTML element usage** - Used semantic headers, sections, navigation, forms, tables, and buttons.
- [X] **Links** - Added site navigation, account actions, and the project GitHub link.
- [X] **Text** - Added game instructions, account labels, trivia, and leaderboard content.
- [X] **3rd party API placeholder** - Added a space for the future daily-trivia API response.
- [X] **Images** - Added design sketches and music-themed page imagery.
- [X] **Login placeholder** - Added username and password fields with a login button.
- [X] **DB data placeholder** - Added sample leaderboard and player-stat data.
- [X] **WebSocket placeholder** - Added a sample live-activity feed.

## 🚀 CSS deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [X] I completed the prerequisites for this deliverable (Simon deployed, GitHub link, Git commits) - Added the project GitHub link and committed the work.
- [X] **Visually appealing colors and layout. No overflowing elements.** - Created a dark burgundy-and-gold theme with responsive page layouts.
- [X] **Use of a CSS framework** - Imported Bootstrap for layout and components.
- [X] **All visual elements styled using CSS** - Styled the header, navigation, panels, forms, game controls, and tables.
- [X] **Responsive to window resizing using flexbox and/or grid display** - Used Bootstrap's responsive grid plus flexbox and CSS grid.
- [X] **Use of a imported font** - Loaded Great Vibes, Montserrat, and Playfair Display from Google Fonts.
- [X] **Use of different types of selectors including element, class, ID, and pseudo selectors** - Used element, class, ID, hover, and focus selectors.

## 🚀 React part 1: Routing deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [X] I completed the prerequisites for this deliverable (Simon deployed, GitHub link, Git commits) - Simon deployment still needs confirmation.
- [X] **Bundled using Vite** - Added Vite dev and build scripts.
- [X] **Components** - Split the app into home, play, and scores React components.
- [X] **Router** - Added routes for home, play, scores, and a not-found page.

## 🚀 React part 2: Reactivity deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] I completed the project prerequisites (project URL and GitHub repository are listed; work is tracked in Git).
- [x] **All functionality implemented or mocked out** - Interactive pages, game controls, local telemetry, simulated live activity, and mock AI coaching are implemented.
- [x] **Hooks** - Used `useState`, `useEffect`, and a custom `useGameSession` hook for reactive UI and game behavior.

## 🚀 Service deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [X] I completed the prerequisites for this deliverable (Simon deployed, GitHub link, Git commits)
- [x] **Node.js/Express HTTP service** - Express listens on port 4000 and provides JSON API routes.
- [x] **Static middleware for frontend** - Express static middleware serves the Vite dist directory with a React Router fallback.
- [x] **Calls to third party endpoints** - The React Home page fetches music questions from The Trivia API.
- [x] **Backend service endpoints** - Added authenticated attempts and personal statistics, plus a public leaderboard.
- [x] **Frontend calls service endpoints** - React uses fetch for accounts, session restoration, game saves, statistics, and rankings.
- [x] **Supports registration, login, logout, and restricted endpoint** - Session cookies authenticate /api/user/me, /api/stats, and POST /api/attempts; logout invalidates the session.
- [x] **Uses BCrypt to hash passwords** - Registration hashes passwords with bcryptjs; login verifies them with bcrypt.compare.

## 🚀 DB deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [X] I completed the prerequisites for this deliverable (Simon deployed, GitHub link, Git commits)
- [x] **Stores data in MongoDB** - Signed-in guesses are saved to MongoDB, and the app reads them back to show personal stats and the public leaderboard.
- [x] **Stores credentials in MongoDB** - Registration saves usernames with bcrypt password hashes in MongoDB, and login checks the submitted password against the stored hash.

## 🚀 WebSocket deliverable

For this deliverable I did the following. I checked the box `[x]` and added a description for things I completed.

- [x] **Prerequisites** - [Simon is deployed](https://simon.curtislingwall.click), Pitch Royale links to GitHub, and the feature was developed across multiple commits.
- [x] **Backend listens for WebSocket connections** - The `ws` server listens on `/ws` through the same HTTP server as Express.
- [x] **Frontend makes a WebSocket connection** - The Play page uses the current site host and opens `ws://` locally or `wss://` over HTTPS.
- [x] **Data sent over WebSocket** - The backend sends a `streak-milestone` event when a saved guess brings a signed-in player to five correct guesses in a row.
- [x] **WebSocket data displayed** - Connected Play pages add the player's name and streak to the live activity feed without reloading.
- [ ] **Application is fully functional** - The public deployment and two-window verification are pending. Follow the [deployment guide](docs/deployment.md).

## Middle C listening tool

- Added an independent Middle C player beside the game on desktop and below it on phones. It works for guests without starting a round.
- An On/Off switch controls a continuous C4 sine loop or a repeating sampled piano C4. Starting, answering, and finishing game rounds leave the player running.
- Moved listening controls into `src/listen` and removed the old one-shot reference button. Leaving the Play page stops playback.
- Removed the Hard mode toggle and round-start restriction. Reference use is tracked locally per question; persistence of assisted/unaided attempts is a later step.
- Verified production build, existing game test, playback state transitions, and desktop/320px/390px browser layouts. Actual phone screen-lock playback is pending.

## Progress page redesign

Reorganized Scores around three questions: accuracy over time, AI coaching, and the next practice session. Kept the leaderboard below the personal progress cards, removed the decorative image and detailed statistics lists, and renamed navigation to Progress & Leaderboard.

This frontend preview preserves the existing stats, coaching, and leaderboard APIs. The chart has an empty state until daily progress data is implemented, and customized practice is visibly disabled as coming soon. Existing overall accuracy is labeled as lifetime notes and chords combined.

## Scorecard foundation

Added daily note/confusion scorecards and small player streak records, a pure historical rebuild function, and a transactional save helper with stable-request deduplication. Existing APIs still use the original calculations. Live migration, browser request IDs, and summary-backed chart/coach/leaderboard endpoints are next. See [scorecard notes](docs/scorecards.md).

## Scorecard save-path activation

New answers now atomically update their original record, UTC daily note/confusion scorecard, and player streak record. Stable per-answer IDs prevent duplicate counting on the browser's single automatic network retry. Save responses and WebSocket milestones no longer reread full history.

Deployment performs a one-time historical rebuild with the old service stopped and skips it after successful initialization. Ordinary startup checks migration readiness without rebuilding history. Added a read-only verification command, migration tests, and an opt-in real MongoDB transaction test. Chart/coach/leaderboard reads still use their existing endpoints until the next checkpoint. See [scorecard setup and verification](docs/scorecards.md).

## Summary-only practice storage

New answers update player and UTC daily note/confusion summaries without creating individual answer documents. Metrics and coaching query only the most recent 30 days; the leaderboard reads the top 25 player cards. A fixed list of 64 recent request hashes protects immediate retries without storing the answers.

Deployment converts existing history once with writers stopped. Existing answers are left untouched, but no new individual answers are added. After conversion, summaries are the source of truth and must not be rebuilt from the now-incomplete legacy history. See [scorecard setup](docs/scorecards.md). Chart rendering and Explore mode remain upcoming.

## Daily accuracy chart

Connected the progress chart to the existing 30-day summary response. Filters separate notes/chords and reference-used/reference-off/not-recorded results. Days without practice stay as gaps, zero-percent days remain visible, and a day selector shows exact correct/attempt counts. Period accuracy is weighted by answers rather than averaging daily percentages. No chart dependency or extra API request was added.

## Simplified progress layout

The chart now shows combined accuracy across all practice, with the day selector retained for exact results. Removed practice/reference filters and the customized-practice card. The AI coach fills the width between the chart and leaderboard. Detailed note/reference summaries remain available to coaching.
