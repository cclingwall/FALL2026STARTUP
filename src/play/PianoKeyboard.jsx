import React from 'react';

const naturalPitchClasses = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const sharpFlatPitchClasses = [
  { note: 'Db', boundary: 1 },
  { note: 'Eb', boundary: 2 },
  { note: 'Gb', boundary: 4 },
  { note: 'Ab', boundary: 5 },
  { note: 'Bb', boundary: 6 }
];

export function PianoKeyboard({ flashingKey, onGuess, disabled = false }) {
  const getKeyClassName = (note, keyType) => [
    'pitch-class-key',
    keyType,
    flashingKey?.correctNote === note ? 'key-correct' : '',
    flashingKey?.note === note && flashingKey.correctNote !== note ? 'key-wrong' : ''
  ].filter(Boolean).join(' ');

  return (
    <div className="piano-keyboard" role="group" aria-label="Pitch class guesses">
      <div className="natural-keys">
        {naturalPitchClasses.map((pitchClass) => (
          <button
            type="button"
            key={pitchClass}
            className={getKeyClassName(pitchClass, 'natural-key')}
            onClick={() => onGuess(pitchClass)}
            disabled={disabled}
            aria-label={`Guess ${pitchClass}${flashingKey?.correctNote === pitchClass ? ', correct answer' : ''}`}
          >
            {pitchClass}
          </button>
        ))}
      </div>
      {sharpFlatPitchClasses.map(({ note, boundary }) => (
        <button
          type="button"
          key={note}
          className={getKeyClassName(note, 'sharp-flat-key')}
          style={{ left: `${(boundary / naturalPitchClasses.length) * 100}%` }}
          onClick={() => onGuess(note)}
          disabled={disabled}
          aria-label={`Guess ${note}${flashingKey?.correctNote === note ? ', correct answer' : ''}`}
        >
          {note}
        </button>
      ))}
    </div>
  );
}
