import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { dailyAccuracy, chartPath } from './chartData.js';

function labelDate(date) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${date}T00:00:00Z`));
}

export function AccuracyChart({ profile, userName, loading, error }) {
  const [selectedDate, setSelectedDate] = useState('');
  const days = dailyAccuracy(profile);
  const practiced = days.filter(day => day.accuracy !== null);
  const selected = practiced.find(day => day.date === selectedDate) ?? practiced.at(-1);
  const attempts = practiced.reduce((sum, day) => sum + day.attempts, 0);
  const correct = practiced.reduce((sum, day) => sum + day.correct, 0);
  const accuracy = attempts ? Math.round(correct / attempts * 100) : null;

  return (
    <>
      <div className="progress-chart">
        <div className="chart-scale" aria-hidden="true"><span>100%</span><span>50%</span><span>0%</span></div>
        <div className={`chart-grid${practiced.length ? ' has-chart' : ''}`}>
          {practiced.length > 0 && !loading && !error ? (
            <>
            <svg className="accuracy-plot" viewBox="0 0 800 250" preserveAspectRatio="none" role="img" aria-labelledby="accuracy-title accuracy-description">
              <title id="accuracy-title">Daily accuracy</title>
              <desc id="accuracy-description">{practiced.length} practice days. {correct} correct out of {attempts} answers. Days without answers are gaps. Use the Day selector below for exact results.</desc>
              <g className="accuracy-grid">{[18, 71.5, 125, 178.5, 232].map(y =>
                <line key={y} x1="0" x2="800" y1={y} y2={y} vectorEffect="non-scaling-stroke" />)}</g>
              <path className="accuracy-line" d={chartPath(days)} vectorEffect="non-scaling-stroke" />
            </svg>
            {days.map((day, index) => day.accuracy !== null && <span key={day.date} aria-hidden="true"
              className={day.date === selected?.date ? 'accuracy-dot is-selected' : 'accuracy-dot'}
              style={{ left: `${2 + index / Math.max(1, days.length - 1) * 96}%`, top: `${(232 - day.accuracy / 100 * 214) / 250 * 100}%` }}
              title={`${labelDate(day.date)}: ${Math.round(day.accuracy)}%, ${day.correct} of ${day.attempts} correct`} />)}
            </>
          ) : (
            <div className="chart-empty" role="status">
              <h4>{loading ? 'Loading your progress...' : error ? 'Progress is unavailable' : 'Your progress takes shape here'}</h4>
              <p>{loading ? 'Your saved practice is on its way.' : error ? 'Use Refresh to try again.' : !userName
                ? 'Sign in to save your practice and build your progress history.'
                : 'No saved practice in the last 30 days. Play a few notes to start your chart.'}</p>
              {!userName && !loading && !error && <Link to="/">Sign in to track progress &rarr;</Link>}
            </div>
          )}
        </div>
      </div>
      {days.length > 0 && <div className="chart-date-axis" aria-hidden="true"><span>{labelDate(days[0].date)}</span><span>{labelDate(days.at(-1).date)}</span></div>}
      {selected && !loading && !error && <div className="chart-day-detail">
        <label>Day<select aria-label="Practice day" value={selected.date} onChange={event => setSelectedDate(event.target.value)}>
          {practiced.map(day => <option value={day.date} key={day.date}>{labelDate(day.date)}</option>)}
        </select></label>
        <p role="status"><strong>{Math.round(selected.accuracy)}%</strong> &middot; {selected.correct} of {selected.attempts} correct</p>
      </div>}
      <div className="progress-chart-footer">
        <p>Last 30 days &middot; UTC dates</p>
        {accuracy !== null && !loading && !error && <p><strong>{accuracy}%</strong> accuracy across {attempts} answers</p>}
      </div>
      <p className="progress-footnote">All practice combined. Each point is one day; gaps mean no practice.</p>
    </>
  );
}
