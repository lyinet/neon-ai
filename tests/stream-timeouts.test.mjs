// Run directly under Node 24+. No real relay, real key or user corpus is used.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeFirstTokenTimeoutMs,
  computeLetterStreamTimeouts,
  consumeSseStream,
  createStreamWatchdog,
  extractAnthropicDelta,
  extractOpenAiChatDelta,
  formatStreamTimeoutMessage,
  normalizeFirstTokenTimeoutSec,
} from '../src/stream-timeouts.ts';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function delayedSse(parts) {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(controller) {
        let elapsed = 0;
        for (const part of parts) {
          elapsed += part.delay;
          setTimeout(() => {
            try {
              controller.enqueue(encoder.encode(part.data));
              if (part.last) controller.close();
            } catch {
              // stream already closed
            }
          }, elapsed);
        }
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } }
  );
}

test('first-token timeout scales with prompt size, is capped and configurable via settings range', () => {
  assert.equal(computeFirstTokenTimeoutMs(200), 77_000); // 75s + 1 * 2s
  assert.equal(computeFirstTokenTimeoutMs(25_730), 127_000); // 75s + 26 * 2s
  assert.equal(computeFirstTokenTimeoutMs(25_730, 120), 120_000); // user cap wins
  assert.equal(computeFirstTokenTimeoutMs(750_000), 300_000); // default cap 300s
  assert.equal(computeFirstTokenTimeoutMs(750_000, 600), 600_000); // configurable upper cap
  assert.equal(computeFirstTokenTimeoutMs(0), 75_000);

  const timeouts = computeLetterStreamTimeouts(25_730);
  assert.equal(timeouts.firstChunkTimeoutMs, 127_000);
  assert.equal(timeouts.idleTimeoutMs, 60_000);
  assert.equal(timeouts.totalTimeoutMs, 427_000);
  assert.equal(computeLetterStreamTimeouts(10).totalTimeoutMs, 377_000);

  assert.equal(normalizeFirstTokenTimeoutSec(undefined), 300);
  assert.equal(normalizeFirstTokenTimeoutSec('240'), 240);
  assert.equal(normalizeFirstTokenTimeoutSec(5), 30);
  assert.equal(normalizeFirstTokenTimeoutSec(999), 600);
  assert.equal(normalizeFirstTokenTimeoutSec('abc', 180), 180);
});

test('timeout messages are readable Chinese with actionable suggestions', () => {
  const first = formatStreamTimeoutMessage('first', '模型 mock-reasoner', 127_000);
  assert.match(first, /首 token 响应超时/);
  assert.match(first, /127 秒/);
  assert.match(first, /非推理模型/);
  assert.match(first, /调大「首 token 超时上限」/);
  assert.match(first, /缩短年度语料/);

  const idle = formatStreamTimeoutMessage('idle', '模型 mock-reasoner', 60_000);
  assert.match(idle, /流式输出中断超时/);
  assert.match(idle, /60 秒/);
  assert.match(idle, /非推理模型/);
  assert.match(idle, /缩短年度语料/);

  const total = formatStreamTimeoutMessage('total', '模型 mock-reasoner', 427_000);
  assert.match(total, /总生成耗时超时/);
  assert.match(total, /427 秒/);
  assert.match(total, /非推理模型/);
  assert.match(total, /调大「首 token 超时上限」/);
  assert.match(total, /缩短年度语料/);
});

test('OpenAI/Anthropic delta extractors treat reasoning fields as reasoning, not body text', () => {
  assert.deepEqual(extractOpenAiChatDelta({ choices: [{ delta: { content: '正文' } }] }), { content: '正文', reasoning: '' });
  assert.deepEqual(extractOpenAiChatDelta({ choices: [{ delta: { reasoning_content: '思考中' } }] }), { content: '', reasoning: '思考中' });
  assert.deepEqual(extractOpenAiChatDelta({ choices: [{ delta: { reasoning: '思考中2', content: '同时正文' } }] }), { content: '同时正文', reasoning: '思考中2' });
  assert.deepEqual(extractOpenAiChatDelta({ choices: [{ text: '旧式' }] }), { content: '旧式', reasoning: '' });
  assert.deepEqual(extractOpenAiChatDelta({ choices: [] }), { content: '', reasoning: '' });
  assert.deepEqual(extractAnthropicDelta({ type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: '推理' } }), { reasoning: '推理' });
  assert.deepEqual(extractAnthropicDelta({ type: 'content_block_delta', delta: { type: 'text_delta', text: '正文' } }), { content: '正文' });
});

test('reasoning_content counts as the first response and is excluded from the letter body', async () => {
  const controller = new AbortController();
  const watchdog = createStreamWatchdog(controller, '模型 mock-reasoner', 200, 800, 5000);
  const reasoning = [];
  const deltas = [];
  const res = delayedSse([
    { delay: 20, data: ': keepalive\n\n' },
    { delay: 50, data: 'data: {"choices":[{"delta":{"reasoning_content":"先思考"}}]}\n\n' },
    // Content arrives after the 200ms first-token timeout; reasoning must have already counted as the first response.
    { delay: 400, data: 'data: {"choices":[{"delta":{"content":"正文"}}]}\n\n' },
    { delay: 20, data: 'data: {"choices":[{"delta":{"content":"继续"}}]}\n\n' },
    { delay: 10, data: 'data: [DONE]\n\n', last: true },
  ]);
  await consumeSseStream(
    res,
    extractOpenAiChatDelta,
    delta => { watchdog.bump(); deltas.push(delta); },
    delta => { watchdog.bump(); reasoning.push(delta); }
  );
  watchdog.cleanup();
  assert.equal(controller.signal.aborted, false);
  assert.equal(watchdog.getAbortReason(), '');
  assert.deepEqual(reasoning, ['先思考']);
  assert.deepEqual(deltas, ['正文', '继续']);
});

test('watchdog aborts on first-token, idle and total timeouts with Chinese guidance', async () => {
  const firstController = new AbortController();
  const firstWatchdog = createStreamWatchdog(firstController, '模型 mock-reasoner', 60, 500, 5000);
  await delay(120);
  firstWatchdog.cleanup();
  assert.equal(firstController.signal.aborted, true);
  assert.match(firstWatchdog.getAbortReason(), /首 token 响应超时/);
  assert.match(firstWatchdog.getAbortReason(), /非推理模型/);
  assert.match(firstWatchdog.getAbortReason(), /调大「首 token 超时上限」/);
  assert.match(firstWatchdog.getAbortReason(), /缩短年度语料/);

  const idleController = new AbortController();
  const idleWatchdog = createStreamWatchdog(idleController, '模型 mock-reasoner', 1000, 60, 5000);
  idleWatchdog.bump();
  await delay(130);
  idleWatchdog.cleanup();
  assert.equal(idleController.signal.aborted, true);
  assert.match(idleWatchdog.getAbortReason(), /流式输出中断超时/);
  assert.match(idleWatchdog.getAbortReason(), /非推理模型/);

  const totalController = new AbortController();
  const totalWatchdog = createStreamWatchdog(totalController, '模型 mock-reasoner', 1000, 1000, 60);
  await delay(130);
  totalWatchdog.cleanup();
  assert.equal(totalController.signal.aborted, true);
  assert.match(totalWatchdog.getAbortReason(), /总生成耗时超时/);
  assert.match(totalWatchdog.getAbortReason(), /缩短年度语料/);
});
