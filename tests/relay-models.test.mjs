// Run directly under Node 24+. All HTTP interactions target local mock servers only.
import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import {
  buildOpenAiModelsUrl,
  parseModelList,
  listOpenAiModels,
  mapRelayHttpStatus,
  describeRelayFetchError,
  RelayModelsError,
} from '../src/relay-models.ts';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

async function withServer(handler, run) {
  const server = http.createServer(handler);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  const base = 'http://127.0.0.1:' + port;
  try { return await run(base); }
  finally {
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
}

async function closedPortBase() {
  const server = http.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return 'http://127.0.0.1:' + port;
}

function readJson(req) {
  return new Promise(resolve => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')); }
      catch { resolve({}); }
    });
  });
}

test('model list URL builder accepts relay URLs with or without /v1 and trailing slashes', () => {
  assert.equal(buildOpenAiModelsUrl('https://relay.example.com'), 'https://relay.example.com/v1/models');
  assert.equal(buildOpenAiModelsUrl('https://relay.example.com/'), 'https://relay.example.com/v1/models');
  assert.equal(buildOpenAiModelsUrl('https://relay.example.com///'), 'https://relay.example.com/v1/models');
  assert.equal(buildOpenAiModelsUrl('https://relay.example.com/v1'), 'https://relay.example.com/v1/models');
  assert.equal(buildOpenAiModelsUrl('https://relay.example.com/v1/'), 'https://relay.example.com/v1/models');
  assert.equal(buildOpenAiModelsUrl('https://relay.example.com/v1/chat/completions'), 'https://relay.example.com/v1/models');
  assert.equal(buildOpenAiModelsUrl('https://relay.example.com/v1/chat/completions/'), 'https://relay.example.com/v1/models');
  assert.equal(buildOpenAiModelsUrl('https://relay.example.com/v1/models'), 'https://relay.example.com/v1/models');
  assert.equal(buildOpenAiModelsUrl('https://relay.example.com/api/v3'), 'https://relay.example.com/api/v3/models');
  assert.equal(buildOpenAiModelsUrl('  http://127.0.0.1:18080/v1/  '), 'http://127.0.0.1:18080/v1/models');
  assert.equal(buildOpenAiModelsUrl('http://127.0.0.1:18080'), 'http://127.0.0.1:18080/v1/models');
  assert.throws(() => buildOpenAiModelsUrl(''), { name: 'RelayModelsError', code: 'missing_url' });
  assert.throws(() => buildOpenAiModelsUrl('ftp://relay.example.com'), { code: 'invalid_url' });
  assert.throws(() => buildOpenAiModelsUrl('https://user:pass@relay.example.com'), { code: 'invalid_url' });
  assert.throws(() => buildOpenAiModelsUrl('https://relay.example.com/v1?token=x'), { code: 'invalid_url' });
  assert.throws(() => buildOpenAiModelsUrl('not a url'), { code: 'invalid_url' });
});

test('model list parser supports OpenAI data arrays, models arrays and string lists', () => {
  assert.deepEqual(parseModelList({ object: 'list', data: [{ id: 'relay-a' }, { id: ' relay-b ', owned_by: 'fixture' }] }), ['relay-a', 'relay-b']);
  assert.deepEqual(parseModelList({ models: ['m1', { id: 'm2' }, 'm1', { model: 'm3' }, '', { id: 7 }] }), ['m1', 'm2', 'm3']);
  assert.deepEqual(parseModelList(['x', 'y']), ['x', 'y']);
  assert.deepEqual(parseModelList({ data: [] }), []);
  assert.deepEqual(parseModelList({ models: [{ id: 'bad\nid' }, { id: 'x'.repeat(201) }, { id: 'ok' }] }), ['ok']);
  assert.throws(() => parseModelList({ object: 'list' }), { code: 'invalid_list' });
  assert.throws(() => parseModelList(null), { code: 'invalid_list' });
  // Large catalogs are never truncated (129 today, more later).
  const many = Array.from({ length: 2500 }, (_, i) => ({ id: 'm-' + i }));
  const parsed = parseModelList({ data: many });
  assert.equal(parsed.length, 2500);
  assert.equal(parsed.at(-1), 'm-2499');
});

test('HTTP error statuses map to distinct Chinese messages without leaking keys', () => {
  const unauthorized = mapRelayHttpStatus(401, 'Unauthorized');
  assert.equal(unauthorized.code, 'unauthorized');
  assert.match(unauthorized.message, /认证失败（HTTP 401）/);
  assert.match(unauthorized.message, /Key 不正确、已过期或没有填写/);
  const forbidden = mapRelayHttpStatus(403, 'Forbidden');
  assert.equal(forbidden.code, 'forbidden');
  assert.match(forbidden.message, /无权访问（HTTP 403）/);
  const notFound = mapRelayHttpStatus(404, 'Not Found');
  assert.equal(notFound.code, 'not_found');
  assert.match(notFound.message, /地址路径不正确（HTTP 404）/);
  assert(notFound.message.includes('/v1'));
  const other = mapRelayHttpStatus(500, 'Internal Server Error', 'boom');
  assert.equal(other.code, 'http_error');
  assert.match(other.message, /中转站返回错误（HTTP 500/);
});

test('fetch/network error classifiers map to clear Chinese messages for each failure kind', () => {
  const refused = describeRelayFetchError(
    Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:18080'), { code: 'ECONNREFUSED' }) }),
    '127.0.0.1:18080'
  );
  assert.equal(refused.code, 'connection_refused');
  assert.match(refused.message, /无法连接中转站（127\.0\.0\.1:18080）/);
  assert.match(refused.message, /端口没有服务在监听/);

  const dns = describeRelayFetchError(
    Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('getaddrinfo ENOTFOUND relay.invalid'), { code: 'ENOTFOUND' }) }),
    'relay.invalid'
  );
  assert.equal(dns.code, 'dns');
  assert.match(dns.message, /域名无法解析/);

  const timeout = describeRelayFetchError(new DOMException('The operation was aborted due to timeout', 'TimeoutError'), '127.0.0.1:18080');
  assert.equal(timeout.code, 'timeout');
  assert.match(timeout.message, /连接中转站超时/);

  const tls = describeRelayFetchError(Object.assign(new Error('certificate has expired'), { code: 'CERT_HAS_EXPIRED' }), 'relay.example.com');
  assert.equal(tls.code, 'tls');
  assert.match(tls.message, /HTTPS 证书校验失败/);

  const cors = describeRelayFetchError(new TypeError('Blocked by CORS policy'), 'relay.example.com');
  assert.equal(cors.code, 'cors');
  assert.match(cors.message, /跨源策略（CORS）拦截/);

  const generic = describeRelayFetchError(new Error('socket hang up for secret-token-123'), 'relay.example.com', 'secret-token-123');
  assert.equal(generic.code, 'network');
  assert(!generic.message.includes('secret-token-123'));
});

test('local mock relay: GET /v1/models with Bearer key succeeds and error responses are classified', async () => {
  const seen = [];
  await withServer(async (req, res) => {
    seen.push({ method: req.method, url: req.url, auth: req.headers.authorization, accept: req.headers.accept });
    const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (req.method === 'GET' && req.url === '/v1/models' && token === 'test-relay-key-123') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ object: 'list', data: [{ id: 'relay-model-a' }, { id: 'relay-model-b', owned_by: 'mock' }] }));
      return;
    }
    if (token === 'key-for-403') { res.writeHead(403); res.end('forbidden'); return; }
    if (token === 'key-for-404') { res.writeHead(404, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'not found' })); return; }
    if (token === 'server-error-key-500') {
      res.writeHead(500, { 'content-type': 'text/plain' });
      res.end('upstream failed for server-error-key-500');
      return;
    }
    if (token === 'key-html-200') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html>not json</html>'); return; }
    if (token === 'key-not-list') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ foo: 'bar' })); return; }
    res.writeHead(401, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'invalid key ' + token }));
  }, async base => {
    const result = await listOpenAiModels(base, 'test-relay-key-123');
    assert.deepEqual(result.models, ['relay-model-a', 'relay-model-b']);
    assert.equal(result.endpoint, base + '/v1/models');
    assert.deepEqual(seen[0], { method: 'GET', url: '/v1/models', auth: 'Bearer test-relay-key-123', accept: 'application/json' });

    // Base URL already ending in /v1 (or with trailing slash) still requests /v1/models, never /v1/v1/models.
    const second = await listOpenAiModels(base + '/v1/', 'test-relay-key-123');
    assert.deepEqual(second.models, ['relay-model-a', 'relay-model-b']);
    assert.equal(seen.at(-1).url, '/v1/models');

    await assert.rejects(listOpenAiModels(base, 'wrong-relay-key-999'), err => {
      assert(err instanceof RelayModelsError);
      assert.equal(err.code, 'unauthorized');
      assert.match(err.message, /认证失败（HTTP 401）/);
      assert(!err.message.includes('wrong-relay-key-999'));
      return true;
    });
    await assert.rejects(listOpenAiModels(base, 'key-for-403'), { code: 'forbidden' });
    await assert.rejects(listOpenAiModels(base, 'key-for-404'), err => {
      assert.equal(err.code, 'not_found');
      assert.match(err.message, /地址路径不正确（HTTP 404）/);
      return true;
    });
    await assert.rejects(listOpenAiModels(base, 'server-error-key-500'), err => {
      assert.equal(err.code, 'http_error');
      assert.match(err.message, /上游|HTTP 500/);
      assert(!err.message.includes('server-error-key-500'));
      assert(err.message.includes('ser****-500'));
      return true;
    });
    await assert.rejects(listOpenAiModels(base, 'key-html-200'), { code: 'invalid_json' });
    await assert.rejects(listOpenAiModels(base, 'key-not-list'), { code: 'invalid_list' });

    // Missing base URL never reaches the network.
    const before = seen.length;
    await assert.rejects(listOpenAiModels('', 'test-relay-key-123'), { code: 'missing_url' });
    assert.equal(seen.length, before);
  });
});

test('connection refused and timeout against local sockets produce clear Chinese errors', async () => {
  const base = await closedPortBase();
  await assert.rejects(listOpenAiModels(base, 'unused-key-123', { timeoutMs: 2000 }), err => {
    assert.equal(err.code, 'connection_refused');
    assert.match(err.message, /端口没有服务在监听/);
    return true;
  });

  await withServer(async () => { /* keep the connection open until the client times out */ }, async hangingBase => {
    await assert.rejects(listOpenAiModels(hangingBase, 'unused-key-123', { timeoutMs: 120 }), err => {
      assert.equal(err.code, 'timeout');
      assert.match(err.message, /连接中转站超时/);
      return true;
    });
  });
});

function makeElement(tag) {
  const el = {
    tagName: String(tag).toUpperCase(),
    children: [],
    attrs: {},
    className: '',
    hidden: false,
    disabled: false,
    value: '',
    dataset: {},
    _text: '',
    setAttribute(key, value) { this.attrs[key] = String(value); },
    getAttribute(key) { return Object.prototype.hasOwnProperty.call(this.attrs, key) ? this.attrs[key] : null; },
    appendChild(child) { this.children.push(child); return child; },
    querySelector() { return null; },
  };
  Object.defineProperty(el, 'textContent', {
    get() { return this._text; },
    set(value) { this._text = String(value); if (this._text === '') this.children = []; },
  });
  return el;
}

test('writer relay buttons fetch ALL models into a searchable listbox, filter case-insensitively and fill Model ID', async () => {
  const requests = [];
  const allModels = ['relay-alpha'];
  for (let i = 0; i < 203; i++) allModels.push('relay-model-' + String(i).padStart(3, '0'));
  allModels.push('relay-beta');
  await withServer(async (req, res) => {
    const body = await readJson(req);
    requests.push({ method: req.method, url: req.url, body });
    if (req.method === 'POST' && req.url === '/api/settings/models') {
      if (body.apiKey === 'rejected-key-000') {
        res.writeHead(502, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: false, code: 'unauthorized', error: '认证失败（HTTP 401）：Key 不正确、已过期或没有填写，请检查中转站 Key' }));
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, models: allModels }));
      return;
    }
    res.writeHead(404); res.end();
  }, async base => {
    const parts = {
      '.test-role-btn': makeElement('button'),
      '.r-fetch-models': makeElement('button'),
      '.r-test-msg': makeElement('div'),
      '.r-model-picker': makeElement('div'),
      '.r-model-search': makeElement('input'),
      '.r-model-options': makeElement('div'),
      '.r-model-count': makeElement('span'),
      '.r-model-empty': makeElement('div'),
      '.r-model': makeElement('input'),
      '.r-url': makeElement('input'),
      '.r-key': makeElement('input'),
      '.r-provider': makeElement('select'),
    };
    parts['.r-model-picker'].hidden = true;
    parts['.r-model-options'].hidden = true;
    parts['.r-model-empty'].hidden = true;
    parts['.r-model'].value = 'gemini-4-neon / claude';
    parts['.r-url'].value = 'http://127.0.0.1:18080/v1/';
    parts['.r-key'].value = 'local-mock-key-777';
    parts['.r-provider'].value = 'neon';
    const card = { dataset: { role: 'writer' }, querySelector: selector => parts[selector] || null };
    const doc = { createElement: tag => makeElement(tag), activeElement: parts['.r-model-search'] };
    const sandbox = { window: {}, document: doc, URL, URLSearchParams };
    vm.runInNewContext(read('public/relay-models.js'), sandbox);
    const relay = sandbox.window.RelayModels;
    const toasts = [];
    const t = (key, vars) => vars ? key + ' ' + JSON.stringify(vars) : key;
    relay.createBindings({
      fetchImpl: (url, options) => fetch(new URL(url, base).href, options),
      t,
      showToast: message => toasts.push(message),
      document: doc,
    })(card);

    const search = parts['.r-model-search'];
    const optionsEl = parts['.r-model-options'];
    const keys = (...pressed) => {
      let prevented = false;
      const event = { key: pressed[0], preventDefault() { prevented = true; } };
      search.onkeydown(event);
      return prevented;
    };

    // 「获取全部模型」 fetches via the same local backend endpoint with the current URL and Key.
    await parts['.r-fetch-models'].onclick();
    assert.equal(requests.length, 1);
    assert.equal(requests[0].method, 'POST');
    assert.equal(requests[0].url, '/api/settings/models');
    assert.deepEqual(requests[0].body, { role: 'writer', baseUrl: 'http://127.0.0.1:18080/v1/', apiKey: 'local-mock-key-777' });
    assert.equal(parts['.r-test-msg'].children[0].textContent, 'settings.relayOk {"count":205}');

    // All 205 models are rendered as listbox options (no truncation), with total/filtered counts beside it.
    assert.equal(parts['.r-model-picker'].hidden, false);
    assert.equal(optionsEl.hidden, false);
    assert.equal(parts['.r-model-empty'].hidden, true);
    assert.equal(optionsEl.children.length, 205);
    assert.equal(optionsEl.children[0].textContent, 'relay-alpha');
    assert.equal(optionsEl.children[204].textContent, 'relay-beta');
    assert.equal(optionsEl.children[0].getAttribute('role'), 'option');
    assert.equal(optionsEl.children[0].getAttribute('data-model-id'), 'relay-alpha');
    assert.equal(parts['.r-model-count'].textContent, 'settings.relayCount {"total":205,"filtered":205}');
    assert.equal(optionsEl.children[0].className, 'r-model-option active');
    assert.equal(search.getAttribute('aria-expanded'), 'true');
    assert.equal(search.getAttribute('aria-activedescendant'), 'relay-model-option-writer-0');
    // The key never appears in the rendered list, counts, feedback or toast.
    assert(!JSON.stringify(optionsEl.children.map(el => el.textContent)).includes('local-mock-key-777'));
    assert(!JSON.stringify(parts['.r-test-msg'].children.map(el => el.textContent)).includes('local-mock-key-777'));
    assert(!String(parts['.r-model-count'].textContent).includes('local-mock-key-777'));

    // Case-insensitive substring filtering keeps the search input focused and its text intact.
    search.value = 'ALPHA';
    search.oninput();
    assert.equal(search.value, 'ALPHA');
    assert.equal(doc.activeElement, search);
    assert.equal(optionsEl.children.length, 1);
    assert.equal(optionsEl.children[0].textContent, 'relay-alpha');
    assert.equal(parts['.r-model-count'].textContent, 'settings.relayCount {"total":205,"filtered":1}');

    search.value = 'Relay-Model-01';
    search.oninput();
    assert.equal(optionsEl.children.length, 10);
    assert.equal(optionsEl.children[0].textContent, 'relay-model-010');
    assert.equal(optionsEl.children[9].textContent, 'relay-model-019');
    assert.equal(parts['.r-model-count'].textContent, 'settings.relayCount {"total":205,"filtered":10}');
    assert.equal(parts['.r-model-empty'].hidden, true);

    // No match shows the localized empty message, hides the list and reports 0 filtered.
    search.value = 'no-such-model-xyz';
    search.oninput();
    assert.equal(optionsEl.children.length, 0);
    assert.equal(optionsEl.hidden, true);
    assert.equal(parts['.r-model-empty'].hidden, false);
    assert.equal(parts['.r-model-empty'].textContent, 'settings.relayNoMatch');
    assert.equal(parts['.r-model-count'].textContent, 'settings.relayCount {"total":205,"filtered":0}');
    assert.equal(search.getAttribute('aria-expanded'), 'false');
    assert.equal(doc.activeElement, search);
    assert.equal(search.value, 'no-such-model-xyz');

    // Keyboard: arrows move the active option (wrapping around) and Enter picks it without losing search focus.
    search.value = 'model-01';
    search.oninput();
    assert.equal(optionsEl.children.length, 10);
    assert.equal(optionsEl.children[0].className, 'r-model-option active');
    assert.equal(keys('ArrowDown'), true);
    assert.equal(optionsEl.children[1].className, 'r-model-option active');
    assert.equal(optionsEl.children[0].className, 'r-model-option');
    assert.equal(search.getAttribute('aria-activedescendant'), 'relay-model-option-writer-1');
    assert.equal(keys('ArrowUp'), true);
    assert.equal(optionsEl.children[0].className, 'r-model-option active');
    assert.equal(keys('ArrowUp'), true);
    assert.equal(optionsEl.children[9].className, 'r-model-option active');
    assert.equal(search.getAttribute('aria-activedescendant'), 'relay-model-option-writer-9');
    assert.equal(keys('Enter'), true);
    assert.equal(parts['.r-model'].value, 'relay-model-019');
    assert.equal(parts['.r-provider'].value, 'custom');
    assert.equal(optionsEl.children[9].getAttribute('aria-selected'), 'true');
    assert.equal(optionsEl.children[0].getAttribute('aria-selected'), 'false');
    assert.equal(parts['.r-test-msg'].children[0].textContent, 'settings.relayPicked {"id":"relay-model-019"}');
    assert.equal(search.value, 'model-01');
    assert.equal(doc.activeElement, search);
    assert.equal(toasts.length, 1);
    assert.match(toasts[0], /relay-model-019/);

    // Clicking an option overwrites the handwritten Model ID and keeps the list usable.
    parts['.r-model'].value = 'handwritten / model';
    search.value = '';
    search.oninput();
    assert.equal(optionsEl.children.length, 205);
    assert.equal(optionsEl.children[204].getAttribute('aria-selected'), 'false');
    let mouseDownPrevented = false;
    optionsEl.children[204].onmousedown({ preventDefault() { mouseDownPrevented = true; } });
    assert.equal(mouseDownPrevented, true);
    optionsEl.children[204].onclick();
    assert.equal(parts['.r-model'].value, 'relay-beta');
    assert.equal(parts['.r-provider'].value, 'custom');
    assert.equal(optionsEl.children[204].getAttribute('aria-selected'), 'true');
    assert.equal(optionsEl.children[0].getAttribute('aria-selected'), 'false');
    assert.equal(parts['.r-test-msg'].children[0].textContent, 'settings.relayPicked {"id":"relay-beta"}');
    assert.equal(toasts.length, 2);
    assert.equal(doc.activeElement, search);

    // 「连通性测试」 still works and reports success using the same backend endpoint.
    await parts['.test-role-btn'].onclick();
    assert.equal(requests.length, 2);
    assert.deepEqual(requests.at(-1).body, { role: 'writer', baseUrl: 'http://127.0.0.1:18080/v1/', apiKey: 'local-mock-key-777' });
    assert.equal(parts['.r-test-msg'].children[0].textContent, 'settings.relayOk {"count":205}');
    assert.equal(optionsEl.children.length, 205);

    // A failed fetch shows the backend's Chinese error message and clears the picker.
    parts['.r-key'].value = 'rejected-key-000';
    search.value = 'stale-filter';
    await parts['.r-fetch-models'].onclick();
    assert.equal(requests.at(-1).body.apiKey, 'rejected-key-000');
    assert.equal(parts['.r-model-picker'].hidden, true);
    assert.equal(optionsEl.children.length, 0);
    assert.equal(optionsEl.hidden, true);
    assert.equal(search.value, '');
    assert.equal(parts['.r-model-count'].textContent, '');
    assert.equal(parts['.r-model-empty'].hidden, true);
    assert.equal(parts['.r-test-msg'].children[0].textContent, '认证失败（HTTP 401）：Key 不正确、已过期或没有填写，请检查中转站 Key');
    assert.equal(parts['.r-model'].value, 'relay-beta');

    // If the local workshop backend itself is unreachable, show the dedicated message instead of raw "Failed to fetch".
    relay.createBindings({
      fetchImpl: () => Promise.reject(new TypeError('Failed to fetch')),
      t,
      showToast: message => toasts.push(message),
      document: doc,
    })(card);
    await parts['.r-fetch-models'].onclick();
    assert.equal(parts['.r-test-msg'].children[0].textContent, 'settings.relayBackendDown');

    assert.deepEqual(Array.from(relay.modelIds({ models: [' a ', 'a', '', { id: 'b' }, { id: 1 }] })), ['a', 'b']);
    assert.deepEqual(Array.from(relay.filterModels(['Relay-Alpha', 'gpt-4o', 'claude-3'], 'ALP')), ['Relay-Alpha']);
    assert.deepEqual(Array.from(relay.filterModels(['Relay-Alpha', 'gpt-4o'], ' gpt ')), ['gpt-4o']);
    assert.deepEqual(Array.from(relay.filterModels(['Relay-Alpha', 'gpt-4o'], '')), ['Relay-Alpha', 'gpt-4o']);
    assert.deepEqual(Array.from(relay.filterModels(['Relay-Alpha', 'gpt-4o'], 'missing')), []);
  });
});
