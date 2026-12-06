import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchCoachInsight, fetchLeaderboard, fetchPlayerStats } from '../utils/gameService.js';
import './scores.css';

export function Scores({ userName, onAuthChange }) {
  const [profile, setProfile] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [statsError, setStatsError] = useState('');
  const [leaderboardError, setLeaderboardError] = useState('');
  const [statsLoading, setStatsLoading] = useState(Boolean(userName));
  const [leaderboardLoading, setLeaderboardLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [coachInsight, setCoachInsight] = useState('');
  const [coachError, setCoachError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLeaderboard([]);
    setLeaderboardError('');
    setLeaderboardLoading(true);
    fetchLeaderboard(controller.signal)
      .then((data) => { if (!controller.signal.aborted) setLeaderboard(data); })
      .catch((error) => { if (!controller.signal.aborted) setLeaderboardError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLeaderboardLoading(false); });
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    const controller = new AbortController();
    setProfile(null);
    setStatsError('');
    setCoachInsight('');
    setCoachError('');
    setStatsLoading(Boolean(userName));
    if (userName) {
      fetchPlayerStats(controller.signal)
        .then((data) => { if (!controller.signal.aborted) setProfile(data); })
        .catch((error) => {
          if (controller.signal.aborted) return;
          if (error.status === 401) onAuthChange('');
          else setStatsError(error.message);
        })
        .finally(() => { if (!controller.signal.aborted) setStatsLoading(false); });
    }
    return () => controller.abort();
  }, [userName, reload, onAuthChange]);

  const handleCoachAnalysis = async () => {
    if (!profile || !profile.recentAttempts || isAnalyzing) {
      return;
    }

    setIsAnalyzing(true);
    setCoachInsight('');
    setCoachError('');
    try {
      const { insight } = await fetchCoachInsight();
      setCoachInsight(insight);
    } catch (error) {
      if (error.status === 401) onAuthChange('');
      else setCoachError(error.message);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const total = profile ? profile.singleTotal + profile.chordTotal : 0;
  const correct = profile ? profile.singleCorrect + profile.chordCorrect : 0;
  const accuracy = total ? Math.round(correct / total * 100) : null;

  return (
    <main className="scores-page container">
      <div className="progress-intro">
        <div>
          <p className="progress-eyebrow">Listen. Learn. Recognize.</p>
          <h2>Your progress</h2>
          <p>A clearer picture of your ear. A little direction for your next session.</p>
        </div>
        <button className="progress-refresh" type="button" disabled={leaderboardLoading || statsLoading}
          onClick={() => setReload((value) => value + 1)}>Refresh</button>
      </div>

      <section className="progress-card progress-overview" aria-labelledby="progress-heading">
        <div className="progress-section-heading">
          <div><p className="progress-eyebrow">01 / Your progress</p><h3 id="progress-heading">Am I improving?</h3></div>
          <span className="progress-period">Accuracy over time</span>
        </div>
        {statsLoading && <p role="status">Loading your progress...</p>}
        {statsError && <p role="alert">{statsError}</p>}
        <div className="progress-chart" aria-label="Accuracy chart awaiting daily practice history">
          <div className="chart-scale" aria-hidden="true"><span>100%</span><span>50%</span><span>0%</span></div>
          <div className="chart-grid">
            <div className="chart-empty">
              <span className="chart-symbol" aria-hidden="true">↗</span>
              <h4>Your progress takes shape here</h4>
              <p>{!userName ? 'Sign in to save your practice and build your progress history.'
                : 'Daily progress tracking is coming soon. Keep practicing to build your history.'}</p>
              {!userName && <Link to="/">Sign in to track progress →</Link>}
            </div>
          </div>
        </div>
        <div className="progress-chart-footer">
          <p>Daily accuracy · History coming soon</p>
          {accuracy !== null && <p><strong>{accuracy}%</strong> recent accuracy · {total} answers in the last 30 days · notes &amp; chords combined</p>}
        </div>
      </section>

      <div className="progress-next-grid">
        <section className="progress-card coach-card" aria-labelledby="coach-heading">
          <p className="progress-eyebrow">02 / Your AI coach</p>
          <h3 id="coach-heading">What needs practice?</h3>
          <p className="progress-card-copy">Find the patterns in your answers, then focus on one thing at a time.</p>
          <div className="coach-message" role="status" aria-live="polite">
            {isAnalyzing ? <p>Looking at your saved practice...</p>
              : coachInsight ? <p>{coachInsight}</p>
              : <p>{!userName ? 'Sign in to get a recommendation based on your saved answers.'
                : !profile || !profile.recentAttempts ? 'Save a few answers first. Your coach needs practice to learn from.'
                : 'Your next breakthrough might be one note away. Ask your coach where to focus.'}</p>}
          </div>
          {coachError && <p role="alert">{coachError}</p>}
          <button type="button" onClick={handleCoachAnalysis} disabled={!profile?.recentAttempts || isAnalyzing}>
            {isAnalyzing ? 'Reviewing practice...' : 'Get my recommendation'}
          </button>
          <p className="progress-footnote">Based on your last 30 days of saved practice.</p>
        </section>

        <section className="progress-card practice-card" aria-labelledby="custom-heading">
          <p className="progress-eyebrow">03 / Your next session</p>
          <h3 id="custom-heading">What should I do next?</h3>
          <p className="progress-card-copy">A practice session that grows with you.</p>
          <div className="custom-practice-option">
            <div><strong>Customized practice</strong><p>Focus on tricky notes and revisit skills when they are due.</p></div>
            <input type="checkbox" role="switch" className="toggle-switch" aria-label="Customized practice"
              aria-describedby="custom-coming-soon" checked={false} disabled readOnly />
          </div>
          <p id="custom-coming-soon" className="progress-footnote">Coming soon · Practice tailored to your progress.</p>
          <Link className="progress-practice-link" to="/play">Continue practicing <span aria-hidden="true">→</span></Link>
          <p className="progress-footnote">For now, continue with regular note or chord practice.</p>
        </section>
      </div>

      <section className="progress-card progress-leaderboard" aria-labelledby="leaderboard-heading">
        <div className="progress-section-heading">
          <div><p className="progress-eyebrow">A little friendly competition</p><h3 id="leaderboard-heading">Leaderboard</h3></div>
          <span className="progress-period">Best streaks</span>
        </div>
        {leaderboardLoading && <p role="status">Loading leaderboard...</p>}
        {leaderboardError && <p role="alert">{leaderboardError}</p>}
        {!leaderboardLoading && !leaderboardError && leaderboard.length === 0 &&
          <p className="leaderboard-empty">Your name could be first. Sign in and start a streak.</p>}
        {leaderboard.length > 0 && <div className="leaderboard-scroll" tabIndex={0} role="region" aria-label="Player rankings">
          <table>
            <caption className="visually-hidden">Players ranked by highest recorded streak</caption>
            <thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">Best streak</th><th scope="col">Achieved</th></tr></thead>
            <tbody>{leaderboard.map((score, index) => (
              <tr key={score.name} className={score.name === userName ? 'current-player' : ''}>
                <td><span className={index < 3 ? 'rank-number rank-top' : 'rank-number'}>{String(index + 1).padStart(2, '0')}</span></td>
                <th scope="row">{score.name}{score.name === userName && <span className="player-you">You</span>}</th>
                <td>{score.highestStreak}</td><td><time dateTime={score.dateRecorded}>{score.dateRecorded}</time></td>
              </tr>
            ))}</tbody>
          </table>
        </div>}
      </section>
    </main>
  );
}
