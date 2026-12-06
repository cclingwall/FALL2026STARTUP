const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
async function helpers() {
  const source = await readFile(require.resolve('../src/scores/chartData.js'), 'utf8');
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
}
test('chart preserves missing days, zero accuracy, reference groups, and mode boundaries', async () => {
  const { dailyAccuracy, chartPath } = await helpers();
  const profile = { period: { start: '2026-12-01', end: '2026-12-04' }, daily: [
    { date: '2026-12-01', groups: { single_unknown: { attempts: 1, correct: 0 }, chords_unknown: { attempts: 10, correct: 10 } } },
    { date: '2026-12-03', groups: { single_assisted: { attempts: 1, correct: 1 }, single_unassisted: { attempts: 9, correct: 1 } } }
  ] };
  const days = dailyAccuracy(profile);
  assert.deepEqual(days.map(d => d.accuracy), [0, null, 20, null]);
  assert.equal(days.reduce((n, d) => n + d.attempts, 0), 11);
  assert.equal(days.reduce((n, d) => n + d.correct, 0), 2);
  assert.equal(dailyAccuracy(profile, 'single', 'assisted')[2].accuracy, 100);
  assert.equal(dailyAccuracy(profile, 'single', 'unassisted')[0].accuracy, null);
  assert.equal(dailyAccuracy(profile, 'single', 'unknown')[0].accuracy, 0);
  assert.equal(dailyAccuracy(profile, 'chords')[0].accuracy, 100);
  assert.equal((chartPath(days).match(/M/g) ?? []).length, 2);
  assert.equal(chartPath(days).includes('L'), false);
});
test('chart bounds the window, ignores invalid counts, and joins only adjacent practice days', async () => {
  const { dailyAccuracy, chartPath } = await helpers();
  assert.deepEqual(dailyAccuracy(null), []);
  const days = dailyAccuracy({ period: { start: '2026-01-01', end: '2026-12-31' }, daily: [
    { date: '2026-01-01', groups: { single_unknown: { attempts: 2, correct: 1 } } },
    { date: '2026-01-02', groups: { single_unknown: { attempts: 1, correct: 1 } } },
    { date: '2026-01-03', groups: { single_unknown: { attempts: 1, correct: 2 } } }
  ] });
  assert.equal(days.length, 30);
  assert.equal(days[2].accuracy, null);
  assert.match(chartPath(days), /^M.*L/);
});
