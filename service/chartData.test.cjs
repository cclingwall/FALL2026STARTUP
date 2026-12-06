const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
async function helpers() {
  const source = await readFile(require.resolve('../src/scores/chartData.js'), 'utf8');
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
}
test('combined accuracy uses daily totals, preserves zero days and leaves gaps', async () => {
  const { dailyAccuracy, chartPath } = await helpers();
  const days = dailyAccuracy({ period: { start: '2026-12-01', end: '2026-12-04' }, daily: [
    { date: '2026-12-01', attempts: 1, correct: 0 },
    { date: '2026-12-03', attempts: 10, correct: 2 }
  ] });
  assert.deepEqual(days.map(d => d.accuracy), [0, null, 20, null]);
  const attempts = days.reduce((sum, d) => sum + d.attempts, 0);
  const correct = days.reduce((sum, d) => sum + d.correct, 0);
  assert.equal(Math.round(correct / attempts * 100), 18);
  assert.equal((chartPath(days).match(/M/g) ?? []).length, 2);
  assert.equal(chartPath(days).includes('L'), false);
});
test('chart bounds its window and ignores invalid counts', async () => {
  const { dailyAccuracy, chartPath } = await helpers();
  assert.deepEqual(dailyAccuracy(null), []);
  const days = dailyAccuracy({ period: { start: '2026-01-01', end: '2026-12-31' }, daily: [
    { date: '2026-01-01', attempts: 2, correct: 1 },
    { date: '2026-01-02', attempts: 1, correct: 1 },
    { date: '2026-01-03', attempts: 1, correct: 2 }
  ] });
  assert.equal(days.length, 30);
  assert.equal(days[2].accuracy, null);
  assert.match(chartPath(days), /^M.*L/);
});
