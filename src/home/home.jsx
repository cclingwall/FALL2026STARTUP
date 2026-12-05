import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './home.css';
import { endSession, submitCredentials } from '../utils/authService.js';

async function fetchMusicTrivia(signal) {
  const response = await fetch(
    'https://the-trivia-api.com/v2/questions?categories=music&limit=1',
    { signal }
  );

  if (!response.ok) {
    throw new Error('Could not load music trivia. Please try again.');
  }

  const data = await response.json();
  const item = data[0];

  if (!item?.question?.text || !item?.correctAnswer) {
    throw new Error('No trivia question was returned.');
  }

  return {
    question: item.question.text,
    answer: item.correctAnswer,
  };
}

export function Home({ userName, onAuthChange }) {
  const [usernameInput, setUsernameInput] = useState(userName || '');
  const [passwordInput, setPasswordInput] = useState('');
  const [trivia, setTrivia] = useState(null);
  const [answerVisible, setAnswerVisible] = useState(false);
  const [triviaLoading, setTriviaLoading] = useState(true);
  const [triviaError, setTriviaError] = useState('');
  const [triviaRequest, setTriviaRequest] = useState(0);
  const navigate = useNavigate();
  const [authPending, setAuthPending] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  const [authMode, setAuthMode] = useState(null);

  // Fetch on mount and whenever Next Question or Try Again is clicked.
  useEffect(() => {
    const controller = new AbortController();

    async function loadTrivia() {
      setTriviaLoading(true);
      setTriviaError('');
      setTrivia(null);
      setAnswerVisible(false);

      try {
        const nextTrivia = await fetchMusicTrivia(controller.signal);
        if (!controller.signal.aborted) {
          setTrivia(nextTrivia);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setTriviaError(error.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setTriviaLoading(false);
        }
      }
    }

    loadTrivia();
    return () => controller.abort();
  }, [triviaRequest]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (authPending) return;

    const action = authMode === 'register' ? 'register' : 'login';
    setAuthPending(true);
    setAuthError('');
    setAuthMessage('');

    try {
      const account = await submitCredentials(action, usernameInput.trim(), passwordInput);
      setPasswordInput('');

      if (action === 'register') {
        setAuthMessage('Account created! You can now log in.');
        setAuthMode('login');
      } else {
        onAuthChange(account.username);
        setAuthMode(null);
      }
    } catch (error) {
      setAuthError(error.message);
    } finally {
      setAuthPending(false);
    }
  };

  const handleLogout = async () => {
    if (authPending) return;

    setAuthPending(true);
    setAuthError('');
    setAuthMessage('');

    try {
      await endSession();
      onAuthChange('');
      setUsernameInput('');
      setPasswordInput('');
    } catch (error) {
      setAuthError(error.message);
    } finally {
      setAuthPending(false);
    }
  };

  const selectAuthMode = (mode) => {
    setAuthMode(mode);
    setAuthError('');
    setAuthMessage('');
    setPasswordInput('');
  };

  return (
    <main className="home-page container">
      <section className="home-intro" aria-labelledby="purpose-heading">
        <img
          className="home-intro-image"
          src="https://images.unsplash.com/photo-1507838153414-b4b713384a76?auto=format&fit=crop&w=1200&q=80"
          alt=""
          width="1200"
          height="800"
        />
        <div className="home-intro-copy">
          <h2 id="purpose-heading">Learn to recognize<br />notes by ear.</h2>
          <p>Build a memory for middle C. Learn the distance between notes. Work toward naming a note just by hearing it.</p>
          <button className="start-practice" type="button" onClick={() => navigate('/play')}>
            <span aria-hidden="true">&#9654;</span> {userName ? 'Continue practicing' : 'Start practicing'}
          </button>
          {!userName && <p className="guest-invitation">Try a round as a guest. Save your progress with an account below.</p>}
        </div>
      </section>

      <ol className="learning-path" aria-label="Your path to note recognition">
        <li>
          <h3>Remember middle C</h3>
          <p>Use C as an anchor you can recall.</p>
        </li>
        <li>
          <h3>Learn intervals</h3>
          <p>Recognize the distance between notes.</p>
        </li>
        <li>
          <h3>Name notes unaided</h3>
          <p>Practice identifying a note on its own.</p>
        </li>
      </ol>

      <div className="home-extras">
        <section className="account-section" aria-labelledby="login-heading">
          <h2 id="login-heading">{userName ? 'Your account' : 'Save your progress'}</h2>
          <p className="account-description">
            {userName ? `Signed in as ${userName}.` : 'Keep your practice history and see how your ear improves.'}
          </p>
          <div aria-live="polite">
            {authPending && <p>Working...</p>}
            {authMessage && <p>{authMessage}</p>}
          </div>
          {authError && <p role="alert">{authError}</p>}
          {userName ? (
            <div className="account-actions">
              <button className="account-primary" type="button" onClick={() => navigate('/scores')}>
                View progress <span aria-hidden="true">&#8594;</span>
              </button>
              <button className="text-button" type="button" onClick={handleLogout} disabled={authPending}>
                Sign out
              </button>
            </div>
          ) : (
            <>
              <div className="account-actions" role="group" aria-label="Account action">
                <button
                  className={authMode !== 'register' ? 'account-primary' : ''}
                  type="button"
                  aria-pressed={authMode === 'login'}
                  aria-controls="account-form"
                  onClick={() => selectAuthMode('login')}
                  disabled={authPending}
                >
                  Sign in
                </button>
                <button
                  className={authMode === 'register' ? 'account-primary' : 'text-button'}
                  type="button"
                  aria-pressed={authMode === 'register'}
                  aria-controls="account-form"
                  onClick={() => selectAuthMode('register')}
                  disabled={authPending}
                >
                  Create account
                </button>
              </div>
              <div id="account-form">
                {authMode && (
                  <form className="account-form" onSubmit={handleSubmit} aria-label={authMode === 'register' ? 'Create account' : 'Sign in'}>
                    <label htmlFor="username">Username</label>
                    <input
                      type="text"
                      id="username"
                      name="username"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      autoFocus
                      disabled={authPending}
                      value={usernameInput}
                      onChange={(event) => setUsernameInput(event.target.value)}
                      required
                    />
                    <label htmlFor="password">Password</label>
                    <input
                      type="password"
                      id="password"
                      name="password"
                      autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                      disabled={authPending}
                      value={passwordInput}
                      onChange={(event) => setPasswordInput(event.target.value)}
                      required
                    />
                    <div className="account-actions">
                      <button className="account-primary" type="submit" disabled={authPending}>
                        {authPending ? 'Working...' : authMode === 'register' ? 'Create account' : 'Sign in'}
                      </button>
                      <button className="text-button" type="button" onClick={() => selectAuthMode(null)} disabled={authPending}>
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </>
          )}
        </section>

        <section className="trivia-section" aria-labelledby="trivia-heading">
          <h2 id="trivia-heading">Music trivia</h2>
          <div aria-live="polite">
            {triviaLoading && <p>Loading a music question...</p>}
            {triviaError && <p role="alert">{triviaError}</p>}
            {trivia && <p className="trivia-question" id="daily-trivia">{trivia.question}</p>}
          </div>
          <div className="trivia-actions">
            {trivia && (
              <button
                className="text-button"
                type="button"
                aria-expanded={answerVisible}
                aria-controls="trivia-answer"
                onClick={() => setAnswerVisible((visible) => !visible)}
              >
                {answerVisible ? 'Hide answer' : 'Reveal answer'}
              </button>
            )}
            <button
              className="text-button"
              type="button"
              disabled={triviaLoading}
              onClick={() => setTriviaRequest((current) => current + 1)}
            >
              {triviaError ? 'Try again' : 'Next question'} <span aria-hidden="true">&#8594;</span>
            </button>
          </div>
          <div id="trivia-answer" aria-live="polite">
            {trivia && answerVisible && <p className="trivia-answer">{trivia.answer}</p>}
          </div>
          <p className="trivia-source">
            Questions provided by{' '}
            <a href="https://the-trivia-api.com/" target="_blank" rel="noopener noreferrer">The Trivia API</a>
          </p>
        </section>
      </div>
      <p className="project-source">
        <a href="https://github.com/cclingwall/FALL2026STARTUP" target="_blank" rel="noopener noreferrer">
          Pitch Royale GitHub Repository <span aria-hidden="true">&#8599;</span>
        </a>
      </p>
    </main>
  );
}
