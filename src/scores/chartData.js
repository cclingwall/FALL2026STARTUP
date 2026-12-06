export function dailyAccuracy(profile, mode = 'single', reference = 'all') {
  const { start, end } = profile?.period ?? {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(end ?? '')) return [];
  const first = Date.parse(`${start}T00:00:00Z`);
  if (!Number.isFinite(first)) return [];
  const byDate = new Map((profile.daily ?? []).map(day => [day.date, day]));
  const result = [];
  for (let i = 0; i < 30; i++) {
    const date = new Date(first + i * 86400000).toISOString().slice(0, 10);
    if (date > end) break;
    let attempts = 0, correct = 0;
    for (const [key, group] of Object.entries(byDate.get(date)?.groups ?? {})) {
      if (!key.startsWith(`${mode}_`) || (reference !== 'all' && key !== `${mode}_${reference}`)) continue;
      if (!Number.isInteger(group.attempts) || !Number.isInteger(group.correct)
        || group.attempts < 0 || group.correct < 0 || group.correct > group.attempts) continue;
      attempts += group.attempts;
      correct += group.correct;
    }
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
