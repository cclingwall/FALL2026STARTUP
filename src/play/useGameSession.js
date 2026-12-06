import { useEffect, useRef, useState } from 'react';
import { noteFrequencies, playChord, playNote, playReferenceC } from './sound.js';
import { submitAttempt } from '../utils/gameService.js';

const playableNotes = Object.keys(noteFrequencies);

function splitTargetNote(noteName) {
  const match = noteName.match(/^([A-G](?:b)?)(\d+)$/);
  if (!match) {
    throw new Error(`Invalid target note "${noteName}".`);
  }

  return { note: match[1], octave: Number(match[2]) };
}

export function useGameSession(userName, onAuthChange) {
  const [gameMode, setGameMode] = useState('single');
  const [hardMode, setHardMode] = useState(false);
  const [targetNote, setTargetNote] = useState(null);
  const [currentStreak, setCurrentStreak] = useState(0);
  const [attemptCount, setAttemptCount] = useState(0);
  const [latestAttempt, setLatestAttempt] = useState(null);
  const [flashingKey, setFlashingKey] = useState(null);
  const [feedback, setFeedback] = useState('Press play to hear your first note.');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState('');
  const saveInProgress = useRef(false);
  const mounted = useRef(true);
  const toneStartTime = useRef(null);
  const referenceUsed = useRef(false);
  const playbackInProgress = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function playAudio(playback) {
    playbackInProgress.current = true;
    setIsPlaying(true);
    try {
      await playback();
    } finally {
      playbackInProgress.current = false;
      if (mounted.current) setIsPlaying(false);
    }
  }

  // Replay an unanswered challenge, or select the next note or chord.
  const handlePlayChallenge = async () => {
    if (saveInProgress.current || playbackInProgress.current) return;
    let nextTarget = targetNote;
    if (!nextTarget) {
      const selectedNote = playableNotes[Math.floor(Math.random() * playableNotes.length)];
      const quality = gameMode === 'chords' ? (Math.random() < 0.5 ? 'major' : 'minor') : null;
      nextTarget = { ...splitTargetNote(selectedNote), quality };
      toneStartTime.current = null;
      referenceUsed.current = false;
      setTargetNote(nextTarget);
    }
    setFlashingKey(null);
    setFeedback(gameMode === 'chords' ? 'Listen to the chord, then guess its root.' : 'Listen to the note.');

    try {
      const note = `${nextTarget.note}${nextTarget.octave}`;
      const recordStart = () => {
        if (!targetNote) toneStartTime.current = Date.now();
      };
      if (nextTarget.quality) {
        await playAudio(() => playChord(note, nextTarget.quality, 1, recordStart));
      } else {
        await playAudio(() => playNote(note, 1, recordStart));
      }
    } catch (error) {
      setTargetNote(null);
      toneStartTime.current = null;
      setFeedback(`Could not play audio: ${error.message}`);
    }
  };

  // Record each guess, update the streak, and replay the guessed pitch.
  const handleGuess = async (guessedNote) => {
    if (playbackInProgress.current || saveInProgress.current) return;
    if (!targetNote || toneStartTime.current === null) {
      setFeedback('Play a challenge before choosing a note.');
      return;
    }

    const responseTimeMs = Date.now() - toneStartTime.current;
    const isCorrect = targetNote.note === guessedNote;
    const attemptEvent = {
      timestamp: new Date().toISOString(),
      isGuest: !userName,
      mode: gameMode,
      hardMode,
      targetNote: targetNote.note,
      targetOctave: targetNote.octave,
      guessedNote,
      isCorrect,
      responseTimeMs,
      usedReferenceC: referenceUsed.current,
      streakAtAttempt: currentStreak
    };
    const targetLabel = `${targetNote.note}${targetNote.octave}`;
    const responseSeconds = (responseTimeMs / 1000).toFixed(1);
    const resultMessage = isCorrect
      ? `Correct! ${targetLabel} identified in ${responseSeconds}s (+1 Streak).`
      : `Not quite. It was ${targetLabel}; your response took ${responseSeconds}s.`;
    // Consume the challenge synchronously so rapid clicks cannot submit it twice.
    toneStartTime.current = null;
    setAttemptCount((count) => count + 1);
    setLatestAttempt(attemptEvent);

    setCurrentStreak(isCorrect ? currentStreak + 1 : 0);
    setFlashingKey({ note: guessedNote, correctNote: targetNote.note });
    setTargetNote(null);
    referenceUsed.current = false;
    setFeedback(resultMessage);

    setSaveError('');
    if (userName) {
      saveInProgress.current = true;
      setIsSaving(true);
      setSaveMessage('Saving result...');
      // Keep audio and answer feedback immediate while the save runs separately.
      submitAttempt(attemptEvent)
        .then(({ profile }) => {
          if (mounted.current) {
            setSaveMessage(`Result saved. Total saved attempts: ${profile.gamesPlayed}.`);
          }
        })
        .catch((error) => {
          if (mounted.current) {
            if (error.status === 401) onAuthChange('');
            setSaveMessage('');
            setSaveError('Could not save this result. ' + error.message);
          }
        })
        .finally(() => {
          saveInProgress.current = false;
          if (mounted.current) setIsSaving(false);
        });
    }

    try {
      await playAudio(() => playNote(`${guessedNote}${targetNote.octave}`));
    } catch (error) {
      setFeedback((currentFeedback) => `${currentFeedback} Could not play your guess: ${error.message}`);
    }
  };

  // The reference pitch is unavailable in Hard Mode and is tracked per challenge.
  const handlePlayReference = async () => {
    if (hardMode || playbackInProgress.current || saveInProgress.current) {
      return;
    }

    try {
      if (targetNote && toneStartTime.current !== null) {
        referenceUsed.current = true;
      }
      await playAudio(() => playReferenceC());
      setFeedback('Reference pitch: C4 (261.63 Hz).');
    } catch (error) {
      setFeedback(`Could not play audio: ${error.message}`);
    }
  };

  // Changing modes cancels the active challenge and its timing data.
  const handleGameModeChange = (nextMode) => {
    if (playbackInProgress.current || saveInProgress.current) return;
    setGameMode(nextMode);
    setTargetNote(null);
    setFlashingKey(null);
    toneStartTime.current = null;
    referenceUsed.current = false;
    setFeedback(
      nextMode === 'chords'
        ? 'Chord mode selected. Play a challenge.'
        : 'Single-note mode selected. Play a challenge.'
    );
  };

  return {
    gameMode,
    hardMode,
    setHardMode,
    currentStreak,
    attemptCount,
    latestAttempt,
    flashingKey,
    hasChallenge: targetNote !== null,
    canGuess: targetNote !== null && !isPlaying && !isSaving,
    feedback,
    isPlaying,
    isSaving,
    saveMessage,
    saveError,
    handlePlayChallenge,
    handleGuess,
    handlePlayReference,
    handleGameModeChange
  };
}
