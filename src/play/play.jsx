import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PianoKeyboard } from './PianoKeyboard.jsx';
import { useGameSession } from './useGameSession.js';
import './play.css';

export function Play({ userName, onAuthChange }) {
  const {
    gameMode,
    hardMode,
    setHardMode,
    currentStreak,
    attemptCount,
    latestAttempt,
    flashingKey,
    hasChallenge,
    canGuess,
    isPlaying,
    feedback,
    isSaving,
    saveMessage,
    saveError,
    handlePlayChallenge,
    handleGuess,
    handlePlayReference,
    handleGameModeChange
  } = useGameSession(userName, onAuthChange);
  const [liveActivity, setLiveActivity] = useState([]);
  const [connectionStatus, setConnectionStatus] = useState('Connecting to live updates…');

  useEffect(() => {
    const socketUrl = new URL('/ws', window.location.href);
    socketUrl.protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    let socket;
    let reconnectTimer;

    function handleMessage({ data }) {
      let milestone;
      try {
        milestone = JSON.parse(data);
      } catch {
        return;
      }
      if (
        milestone?.type !== 'streak-milestone' ||
        typeof milestone.username !== 'string' ||
        !Number.isInteger(milestone.streak) || milestone.streak < 1 ||
        typeof milestone.timestamp !== 'string'
      ) return;

      setLiveActivity((events) => [
        {
          id: `milestone-${milestone.username}-${milestone.timestamp}`,
          message: `${milestone.username} reached a ${milestone.streak}-note streak!`,
          type: 'peer'
        },
        ...events
      ].slice(0, 6));
    }

    function connect() {
      socket = new WebSocket(socketUrl);
      socket.onmessage = handleMessage;
      socket.onopen = () => setConnectionStatus('Live updates connected.');
      socket.onclose = () => {
        setConnectionStatus('Connection lost. Reconnecting…');
        reconnectTimer = window.setTimeout(connect, 3000);
      };
    }

    connect();

    return () => {
      window.clearTimeout(reconnectTimer);
      socket.onopen = null;
      socket.onclose = null;
      socket.onmessage = null;
      socket.close();
    };
  }, []);

  // Show fast guesses and guest streaks immediately on this page.
  useEffect(() => {
    const attempt = latestAttempt;
    if (!attempt || !attempt.isCorrect) {
      return;
    }

    const messages = [];
    if (attempt.responseTimeMs < 1200) {
      messages.push(`⚡ You identified ${attempt.targetNote}${attempt.targetOctave} in under 1.2 seconds!`);
    }
    if (attempt.isGuest && attempt.streakAtAttempt + 1 === 5) {
      messages.push('You just reached a 5-note streak!');
    }

    if (messages.length > 0) {
      setLiveActivity((events) => [
        ...messages.map((message) => ({
          id: `${Date.now()}-${Math.random()}`,
          message,
          type: 'you'
        })),
        ...events
      ].slice(0, 6));
    }
  }, [latestAttempt]);

  const challengeName = gameMode === 'chords' ? 'chord' : 'note';
  let playLabel = attemptCount > 0 ? `Next ${challengeName}` : `Play ${challengeName}`;
  if (isPlaying) playLabel = 'Playing...';
  else if (isSaving) playLabel = 'Saving...';
  else if (hasChallenge) playLabel = `Replay ${challengeName}`;

  return (
    <main className="play-page container">
      <div className="practice-layout">
        <section className="practice-panel" aria-labelledby="trainer-heading">
          <div className="practice-heading">
            <h2 id="trainer-heading">Train your ear</h2>
            <p>{gameMode === 'chords' ? 'Hear a chord. Choose its root note.' : 'Hear a note. Choose its key.'}</p>
          </div>

          <div className="challenge-player">
            <button
              className={hasChallenge ? 'challenge-play is-replay' : 'challenge-play'}
              type="button"
              onClick={handlePlayChallenge}
              disabled={isPlaying || isSaving}
            >
              <span className="play-symbol" aria-hidden="true">{hasChallenge && !isPlaying ? <>&#8635;</> : <>&#9654;</>}</span>
              <span>{playLabel}</span>
            </button>
            <p className="round-cue" role="status">
              {canGuess ? 'Choose a key below, or replay the sound.' : isPlaying ? 'Listen to the sound.' : ' '}
            </p>
          </div>

          <div className={canGuess || flashingKey ? 'keyboard-area' : 'keyboard-area is-waiting'}>
            <PianoKeyboard flashingKey={flashingKey} onGuess={handleGuess} disabled={!canGuess} />
          </div>
          <div className="game-feedback" aria-live="polite">
            {flashingKey && <span className="feedback-symbol" aria-hidden="true">{flashingKey.note === flashingKey.correctNote ? <>&#10003;</> : <>&#8594;</>}</span>}
            {!hasChallenge && <p>{feedback}</p>}
          </div>

          <div className="session-summary">
            <span>Streak <strong>{currentStreak}</strong></span>
            <span>Guesses <strong>{attemptCount}</strong></span>
            {userName && <Link to="/scores">View progress <span aria-hidden="true">&#8594;</span></Link>}
          </div>
          {userName ? (
            <div className="save-status" role="status">{saveMessage}</div>
          ) : (
            <p className="guest-status">Guest practice. <Link to="/">Sign in to save progress</Link></p>
          )}
          {saveError && <p role="alert">{saveError}</p>}

          <details className="practice-options">
            <summary>Practice options</summary>
            <div className="options-content">
              <fieldset className="practice-modes" disabled={isPlaying || isSaving}>
                <legend>Practice sound</legend>
                <div className="practice-choices">
                  <label className={`practice-choice ${gameMode === 'single' ? 'is-selected' : ''}`}>
                    <input
                      type="radio"
                      name="game-mode"
                      value="single"
                      aria-label="Notes"
                      checked={gameMode === 'single'}
                      onChange={() => handleGameModeChange('single')}
                    />
                    <span><strong>Notes</strong><small>Identify one note.</small></span>
                  </label>
                  <label className={`practice-choice ${gameMode === 'chords' ? 'is-selected' : ''}`}>
                    <input
                      type="radio"
                      name="game-mode"
                      value="chords"
                      aria-label="Chords"
                      checked={gameMode === 'chords'}
                      onChange={() => handleGameModeChange('chords')}
                    />
                    <span><strong>Chords</strong><small>Identify the root.</small></span>
                  </label>
                </div>
              </fieldset>
              <label className="option-row hard-mode-toggle">
                <span><strong>Hard mode</strong><small>Practice without middle C.</small></span>
                <input
                  type="checkbox"
                  role="switch"
                  aria-label="Hard mode"
                  checked={hardMode}
                  disabled={isPlaying || isSaving}
                  onChange={(event) => setHardMode(event.target.checked)}
                />
              </label>
              <div className="option-row">
                <span><strong>Middle C</strong><small>{hardMode ? 'Turn off hard mode to listen.' : 'Hear your reference pitch.'}</small></span>
                <button
                  className="reference-pitch"
                  type="button"
                  aria-label="Hear middle C"
                  onClick={handlePlayReference}
                  disabled={hardMode || isPlaying || isSaving}
                >
                  <span aria-hidden="true">&#9654;</span> Listen
                </button>
              </div>
            </div>
          </details>
        </section>

        <aside className="activity-panel" aria-labelledby="activity-heading">
          <h2 id="activity-heading">Live activity</h2>
          <p className="activity-caption" role="status">{connectionStatus}</p>
          {liveActivity.length === 0 && <p className="activity-empty">Player milestones will appear here.</p>}
          <ul className="live-activity" aria-live="polite">
            {liveActivity.map((event) => (
              <li className={`activity-${event.type}`} key={event.id}>
                {event.message}
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </main>
  );
}
