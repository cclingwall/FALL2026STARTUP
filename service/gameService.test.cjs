const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');

test('browser retries a lost response with the identical answer ID and reference flag', async () => {
  const source = await readFile(require.resolve('../src/utils/gameService.js'), 'utf8');
  const service = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  const originalFetch = global.fetch;
  const requests = [];
  const answer = { requestId: 'stable_answer_0000001', mode: 'single', targetNote: 'C', guessedNote: 'F',
    targetOctave: 4, responseTimeMs: 1000, usedReferenceC: true };
  try {
    global.fetch = async (url, options) => {
      requests.push(options.body);
      if (requests.length === 1) throw new TypeError('Response lost');
      return new Response(JSON.stringify({ duplicate: true, profile: { gamesPlayed: 1 } }), { status: 200 });
    };
    assert.equal((await service.submitAttempt(answer)).duplicate, true);
    assert.equal(requests.length, 2);
    assert.equal(requests[0], requests[1]);
    assert.deepEqual(JSON.parse(requests[0]), answer);
    let calls = 0;
    global.fetch = async () => { calls++; return new Response(JSON.stringify({ message: 'Invalid answer' }), { status: 400 }); };
    await assert.rejects(service.submitAttempt(answer), { status: 400 });
    assert.equal(calls, 1);
  } finally { global.fetch = originalFetch; }
});
