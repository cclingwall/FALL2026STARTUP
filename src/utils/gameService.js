async function requestGame(path, options = {}) {
  let response;
  try {
    response = await fetch(path, options);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw Object.assign(new Error('Could not reach the game service. Please check your connection.'), { code: 'NETWORK' });
  }
  if (response.status === 401) {
    const error = new Error('Your session expired. Log in again to access saved results.');
    error.status = response.status;
    throw error;
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error(data?.message || 'The game service could not complete the request.'), { status: response.status });
  if (!data) throw new Error('The game service returned an invalid response.');
  return data;
}

export async function submitAttempt(attempt) {
  const { mode, targetNote, guessedNote, targetOctave, responseTimeMs, usedReferenceC } = attempt;
  // Reuse one ID/body for both network attempts, even if the first response was lost.
  const requestId = attempt.requestId ?? crypto.randomUUID();
  const options = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestId, mode, targetNote, guessedNote, targetOctave, responseTimeMs, usedReferenceC }),
  };
  try {
    return await requestGame('/api/attempts', options);
  } catch (error) {
    if (error.code !== 'NETWORK' && error.status !== 503) throw error;
    await new Promise(resolve => setTimeout(resolve, 350));
    return requestGame('/api/attempts', options);
  }
}

export const fetchPlayerStats = (signal) => requestGame('/api/stats', { signal });
export const fetchLeaderboard = (signal) => requestGame('/api/leaderboard', { signal });
export const fetchCoachInsight = () => requestGame('/api/coach', { method: 'POST' });
