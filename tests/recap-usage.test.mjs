// Synthetic tests for token usage aggregation and Magpie ledger loading.
import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import os from 'node:os';
import { promises as fs } from 'node:fs';
import { gzipSync } from 'node:zlib';
import {
  normalizeModel, clientLabel, parseUsageCsv, aggregateUsage,
  summarizeLocalUsage, loadMagpieUsage, rowFromRecord,
} from '../recap/usage.mjs';

const csv = [
  'time,agent,requested_model,model,input_tokens,output_tokens,cache_write_tokens,cache_read_tokens,reasoning_tokens,status',
  '2025-01-15T10:00:00Z,claude,group/all-deepseek-v4.1-flash,deepseek-v4.1-flash,100,20,5,200,0,200',
  '2025-01-16T10:00:00Z,codex,magpie/v4.1-flash-max,v4.1-flash-max,50,10,0,0,0,200',
  '2025-02-01T10:00:00Z,claude,group/all-some,"group/all-other",10,5,0,0,0,200',
  '2024-12-31T23:00:00Z,claude,claude-opus-5.5,claude-opus-5.5,999,1,0,0,0,200',
].join('\n');

test('model aliases normalize to families and proxy-only names are excluded', () => {
  for (const raw of [
    'magpie/v4.1-flash-max', 'deepseek-v4.1-flash-1017-free', 'v4.1-flash-free',
  ]) assert.equal(normalizeModel(raw), 'deepseek-v4.1-flash', raw);
  // Proxy-only aliases never become model names; they aggregate as Other.
  for (const raw of [
    'group/all-deepseek-v4.1-flash', 'opencode/magpie/auto/group/all-deepseek-flash',
  ]) assert.equal(normalizeModel(raw), null, raw);
  assert.equal(normalizeModel('claude-opus-5.5'), 'claude-opus-5.5');
  assert.equal(normalizeModel('muse-ember-1.1-free'), 'muse-ember-1.1-free');
  assert.equal(normalizeModel('group/all-unknown'), null);
  assert.equal(normalizeModel('magpie/auto/'), null);
  assert.equal(normalizeModel(''), null);
  assert.equal(clientLabel('claude'), 'Claude Code');
  assert.equal(clientLabel('minimax-code'), 'MiniMax Code');
  assert.equal(clientLabel('group'), 'Other');
  assert.equal(clientLabel('some-custom'), 'Some Custom');
});

test('CSV parsing and aggregation separate cache reads, fresh tokens and model families', () => {
  const rows = parseUsageCsv(csv);
  assert.equal(rows.length, 4);
  const usage = aggregateUsage(rows, { year: 2025, timeZone: 'UTC' });
  assert.equal(usage.source, 'magpie');
  assert.equal(usage.available, true);
  assert.equal(usage.total, 400);
  assert.equal(usage.input, 160);
  assert.equal(usage.output, 35);
  assert.equal(usage.cacheRead, 200);
  assert.equal(usage.cacheWrite, 5);
  assert.equal(usage.fresh, 195);
  assert.equal(usage.requests, 3);
  assert.equal(usage.hitRate, 200 / 365);
  assert.equal(usage.monthly[0].total, 385);
  assert.equal(usage.monthly[1].total, 15);
  assert.equal(usage.monthly[0].fresh, 180);
  assert.equal(usage.monthly[0].cacheRead, 200);
  assert.deepEqual(usage.byClient.map(row => [row.label, row.tokens]), [['Claude Code', 340], ['Codex', 60]]);
  assert.deepEqual(usage.byModelFamily.map(row => [row.label, row.tokens]), [['deepseek-v4.1-flash', 385], ['Other', 15]]);
  // The out-of-year row is ignored by year filtering.
  const all = aggregateUsage(rows, { timeZone: 'UTC' });
  assert.equal(all.total, 1400);
});

test('loadMagpieUsage prefers explicit CSV, then the CLI runner, then ledger files', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'neon-usage-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const oneRow = (agent, input) => [
    'time,agent,model,input_tokens,output_tokens,cache_read_tokens,cache_write_tokens',
    '2025-03-02T00:00:00Z,' + agent + ',deepseek-v4.1-flash,' + input + ',1,0,0',
  ].join('\n');
  const fromCsv = await loadMagpieUsage({ year: 2025, timeZone: 'UTC', csvText: oneRow('claude', 11), magpieDir: dir, runCli: async () => oneRow('codex', 99) });
  assert.equal(fromCsv.byClient[0].label, 'Claude Code');
  assert.equal(fromCsv.byClient[0].tokens, 12);
  const fromCli = await loadMagpieUsage({ year: 2025, timeZone: 'UTC', magpieDir: dir, runCli: async () => oneRow('codex', 21) });
  assert.equal(fromCli.byClient[0].label, 'Codex');
  assert.equal(fromCli.total, 22);
  assert.equal(await loadMagpieUsage({ year: 2025, timeZone: 'UTC', magpieDir: dir, runCli: async () => '' }), null);
  await fs.writeFile(path.join(dir, 'usage.jsonl'), JSON.stringify({ t: '2025-04-01T00:00:00Z', agent: 'claude', model: 'magpie/v4.1-flash-max', in: 30, out: 3, cache_read: 7 }) + '\n');
  await fs.mkdir(path.join(dir, 'usage-archive'));
  await fs.writeFile(path.join(dir, 'usage-archive', 'part.jsonl.gz'), gzipSync(
    JSON.stringify({ t: '2025-05-01T00:00:00Z', agent: 'codex', model: 'claude-opus-5.5', in: 40, out: 4 }) + '\n'));
  const fromLedger = await loadMagpieUsage({ year: 2025, timeZone: 'UTC', magpieDir: dir, runCli: async () => '' });
  assert.equal(fromLedger.total, 84);
  assert.deepEqual(fromLedger.byModelFamily.map(r => r.label), ['claude-opus-5.5', 'deepseek-v4.1-flash']);
  // A malformed ledger directory falls back to null instead of touching the real home.
  assert.equal(await loadMagpieUsage({ year: 2025, timeZone: 'UTC', magpieDir: path.join(dir, 'missing'), runCli: async () => '' }), null);
});

test('local session usage is a labelled partial fallback and keeps monthly splits', () => {
  const activity = {
    localUsage: {
      source: 'local', available: true, input: 100, output: 50, cacheRead: 200, cacheWrite: 10, reasoning: 5,
      monthly: Array.from({ length: 12 }, (_, i) => i === 0
        ? { month: 1, input: 50, output: 25, cacheRead: 100, cacheWrite: 5 }
        : { month: i + 1, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }),
    },
    sources: [
      { source: 'Claude Code', tokens: { input: 100, output: 50, cacheRead: 200, cacheWrite: 10 } },
      { source: 'Codex', tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } },
    ],
  };
  const usage = summarizeLocalUsage(activity, { year: 2025, timeZone: 'UTC' });
  assert.equal(usage.source, 'local');
  assert.equal(usage.available, true);
  assert.equal(usage.total, 360);
  assert.equal(usage.fresh, 150);
  assert.equal(usage.cacheRead, 200);
  assert.equal(usage.requests, 0);
  assert.equal(usage.monthly[0].total, 180);
  assert.deepEqual(usage.byClient.map(row => row.label), ['Claude Code']);
  assert.deepEqual(usage.byModelFamily, []);
  const none = summarizeLocalUsage({ localUsage: { available: false } }, { year: 2025 });
  assert.equal(none.source, 'local');
  assert.equal(none.available, false);
  assert.equal(none.total, 0);
});

test('record normalization tolerates numeric coercions', () => {
  const row = rowFromRecord({ time: '2025-01-01', agent: ' claude ', model: ' group/all-x ', input_tokens: '1,200', output_tokens: 3 });
  assert.equal(row.input, 1200);
  assert.equal(row.output, 3);
  assert.equal(row.agent, 'claude');
  assert.equal(normalizeModel(row.model), null);
});
