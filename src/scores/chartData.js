export function dailyAccuracy(profile) {
  const { start, end } = profile?.period ?? {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(end ?? '')) return [];
  const first = Date.parse(`${start}T00:00:00Z`);
  if (!Number.isFinite(first)) return [];
  const byDate = new Map((profile.daily ?? []).map(day => [day.date, day]));
  const result = [];
  for (let i = 0; i < 30; i++) {
    const date = new Date(first + i * 86400000).toISOString().slice(0, 10);
    if (date > end) break;
    const day = byDate.get(date);
    const valid = Number.isInteger(day?.attempts) && Number.isInteger(day?.correct)
      && day.attempts >= 0 && day.correct >= 0 && day.correct <= day.attempts;
    const attempts = valid ? day.attempts : 0;
    const correct = valid ? day.correct : 0;
    result.push({ date, attempts, correct, accuracy: attempts ? correct / attempts * 100 : null });
  }
  return result;
}

export function chartPath(days) {
  let path = '', move = true;
  days.forEach((day, index) => {
    if (day.accuracy === null) { move = true; return; }
    const x = 16 + index / Math.max(1, days.length - 1) * 768;
    const y = 232 - day.accuracy / 100 * 214;
    path += `${move ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)} `;
    move = false;
  });
  return path.trim();
}
