import React, { useCallback, useEffect, useRef, useState } from 'react';
import './MiddleCPlayer.css';

const tracks = {
  sine: '/audio/middle-c-sine.wav',
  piano: '/audio/piano/C4.mp3'
};

export function MiddleCPlayer({ onPlaybackChange }) {
  const [sound, setSound] = useState('sine');
  const [isOn, setIsOn] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const audioRef = useRef(null);
  const requested = useRef(false);
  const requestId = useRef(0);

  const stop = useCallback(() => {
    requestId.current += 1;
    requested.current = false;
    audioRef.current.pause();
    setIsOn(false);
    setIsLoading(false);
    onPlaybackChange(false);
  }, [onPlaybackChange]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      requestId.current += 1;
      requested.current = false;
      audio.pause();
    };
  }, []);

  function start(mode) {
    const audio = audioRef.current;
    const id = ++requestId.current;
    requested.current = true;
    setIsLoading(true);
    setError('');
    if (audio.getAttribute('src') !== tracks[mode]) audio.src = tracks[mode];
    audio.currentTime = 0;
    audio.volume = 0.65;
    audio.play().catch(() => {
      // Ignore an old play request canceled by switching sounds or turning off.
      if (requestId.current !== id) return;
      stop();
      setError('Could not start Middle C. Try switching it on again.');
    });
  }

  function selectSound(mode) {
    setSound(mode);
    setError('');
    if (requested.current) start(mode);
  }

  function handlePlaying() {
    if (audioRef.current.paused) return;
    requested.current = true;
    setIsOn(true);
    setIsLoading(false);
    onPlaybackChange(true);
  }

  function handlePause() {
    // A pause event from an old source can arrive after the new source starts.
    if (!audioRef.current.paused) return;
    stop();
  }

  return (
    <section className="middle-c-player" aria-labelledby="middle-c-heading">
      <div className="middle-c-heading">
        <h2 id="middle-c-heading">Middle C <span>C4</span></h2>
        <label className="middle-c-power">
          <span aria-hidden="true">{isOn || isLoading ? 'On' : 'Off'}</span>
          <input
            className="toggle-switch"
            type="checkbox"
            role="switch"
            aria-label="Middle C playback"
            checked={isOn || isLoading}
            onChange={(event) => event.target.checked ? start(sound) : stop()}
          />
        </label>
      </div>
      <fieldset className="middle-c-sounds">
        <legend>Reference sound</legend>
        {['sine', 'piano'].map((mode) => (
          <label className={sound === mode ? 'is-selected' : ''} key={mode}>
            <input
              type="radio"
              name="reference-sound"
              value={mode}
              checked={sound === mode}
              onChange={() => selectSound(mode)}
            />
            {mode === 'sine' ? 'Sine' : 'Piano'}
          </label>
        ))}
      </fieldset>
      <p className="middle-c-description">
        {sound === 'sine' ? 'A steady middle C to listen to.' : 'Middle C repeats and rings out.'}
      </p>
      <p className="middle-c-status" role="status">
        {isLoading ? 'Loading sound...' : isOn ? 'Playing middle C.' : 'Listen on its own or alongside practice.'}
      </p>
      {error && <p role="alert">{error}</p>}
      <audio
        ref={audioRef}
        loop
        preload="none"
        onPlaying={handlePlaying}
        onPause={handlePause}
        onError={() => {
          if (!audioRef.current.error) return;
          stop();
          setError('Could not load Middle C. Try switching it on again.');
        }}
      />
    </section>
  );
}
