const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadAiClient({ initialStorage = {}, onUpstreamFetch } = {}) {
  const store = new Map(Object.entries(initialStorage));
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); }
  };

  const upstreamCalls = [];
  const baseFetch = async (url, init) => {
    upstreamCalls.push({ url, init });
    if (onUpstreamFetch) {
      return onUpstreamFetch(url, init);
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const sandbox = {
    window: null,
    localStorage,
    fetch: baseFetch,
    location: { href: 'https://example.github.io/celengan-keuangan/' },
    Response,
    Headers,
    URL,
    AbortController,
    setTimeout,
    clearTimeout,
    Promise,
    JSON,
    Object,
    Array,
    String,
    Number,
    Math,
    Error
  };
  sandbox.window = sandbox;

  const code = fs.readFileSync(path.join(__dirname, '..', 'ai-client.js'), 'utf8');
  vm.runInNewContext(code, sandbox, { filename: 'ai-client.js' });
  return { win: sandbox, store, upstreamCalls };
}

test('CelenganAIKey menyimpan, membaca, dan menghapus key di localStorage', () => {
  const { win, store } = loadAiClient();
  assert.equal(win.CelenganAIKey.get(), '');
  win.CelenganAIKey.set('  AIzaSyTestKey123  ');
  assert.equal(store.get('celengan_gemini_api_key'), 'AIzaSyTestKey123');
  assert.equal(win.CelenganAIKey.get(), 'AIzaSyTestKey123');
  win.CelenganAIKey.remove();
  assert.equal(win.CelenganAIKey.get(), '');
  assert.equal(store.has('celengan_gemini_api_key'), false);
});

test('safeParseJson membersihkan markdown fence dan teks di luar kurung kurawal', () => {
  const { win } = loadAiClient();
  const { safeParseJson } = win.CelenganAIClient;
  assert.deepEqual(
    safeParseJson('```json\n{"headline":"Bagus","highlights":["A"],"tip":"Hemat"}\n```'),
    { headline: 'Bagus', highlights: ['A'], tip: 'Hemat' }
  );
  assert.deepEqual(
    safeParseJson('Berikut hasil JSON:\n{"categoryId":"c1","categoryName":"Jajan"}\nTerima kasih.'),
    { categoryId: 'c1', categoryName: 'Jajan' }
  );
  assert.equal(safeParseJson('tidak ada json'), null);
});

test('GET /api/ai/status mengikuti ketersediaan key di localStorage', async () => {
  const { win } = loadAiClient();
  let res = await win.fetch('/api/ai/status');
  assert.equal(res.status, 200);
  let body = await res.json();
  assert.equal(body.available, false);
  assert.equal(body.reason, 'not_configured');
  assert.equal(body.freeTierNotice, true);

  win.CelenganAIKey.set('AIzaSyReadyKey');
  res = await win.fetch('/api/ai/status');
  body = await res.json();
  assert.equal(body.available, true);
  assert.equal(body.reason, 'ok');
  assert.deepEqual(body.features, { categorize: true, summary: true, anomaly: true });
});

test('POST /api/ai/* mewajibkan header x-ai-consent: 1', async () => {
  const { win, upstreamCalls } = loadAiClient({
    initialStorage: { celengan_gemini_api_key: 'AIzaSyTest' }
  });
  const res = await win.fetch('/api/ai/categorize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ consentAccepted: true, description: 'beli kopi', categories: [{ id: 'c1', name: 'Jajan' }] })
  });
  assert.equal(res.status, 403);
  const json = await res.json();
  assert.equal(json.code, 'consent_required');
  assert.equal(upstreamCalls.length, 0);
});

test('POST /api/ai/categorize menyensor nominal/tag dan memanggil gemini-3.1-flash-lite', async () => {
  const { win, upstreamCalls } = loadAiClient({
    initialStorage: { celengan_gemini_api_key: 'AIzaSyCatKey' },
    onUpstreamFetch: async () => new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [{ text: '```json\n{"categoryId":"c2","categoryName":"Jajan","confidence":"tinggi","reason":"Minuman kopi"}\n```' }]
        }
      }]
    }), { status: 200 })
  });

  const res = await win.fetch('/api/ai/categorize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-ai-consent': '1' },
    body: JSON.stringify({
      consentAccepted: true,
      description: 'beli kopi kenangan Rp 35.000 50rb @jago #jajan norek 1234567890',
      categories: [{ id: 'c1', name: 'Makan' }, { id: 'c2', name: 'Jajan' }]
    })
  });

  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.categoryId, 'c2');
  assert.equal(data.categoryName, 'Jajan');
  assert.equal(upstreamCalls.length, 1);
  assert.match(upstreamCalls[0].url, /generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.1-flash-lite:generateContent\?key=AIzaSyCatKey/);
  const sent = JSON.parse(upstreamCalls[0].init.body);
  assert.equal(sent.generationConfig.maxOutputTokens, 250);
  const promptText = sent.contents[0].parts[0].text;
  assert.doesNotMatch(promptText, /35\.000|50rb|@jago|#jajan|1234567890/);
  assert.match(promptText, /beli kopi kenangan norek/);
});

test('POST /api/ai/summary & /api/ai/anomaly memanggil gemini-4-hydrogen dan meneruskan fetch non-AI', async () => {
  const { win, upstreamCalls } = loadAiClient({
    initialStorage: { celengan_gemini_api_key: 'AIzaSyMainKey' },
    onUpstreamFetch: async (url) => {
      if (url.includes('gemini-4-hydrogen')) {
        if (url.includes('AIzaSyMainKey')) {
          return new Response(JSON.stringify({
            candidates: [{
              content: {
                parts: [{
                  text: JSON.stringify({
                    headline: 'Makan mendominasi 55% pengeluaran.',
                    highlights: ['Makan 55%', 'Transport 20%'],
                    tip: 'Pertahankan batas makan.',
                    summary: 'Kategori Jajan naik signifikan.',
                    explanations: [{ category: 'Jajan', note: 'Naik 40% dari rata-rata.' }]
                  })
                }]
              }
            }]
          }), { status: 200 });
        }
      }
      return new Response('ok', { status: 200 });
    }
  });

  const sumRes = await win.fetch('/api/ai/summary', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-ai-consent': '1' },
    body: JSON.stringify({
      consentAccepted: true,
      period: '2026-11',
      categories: [{ name: 'Makan', sharePct: 55, vsPrevPct: 5, vsBudgetPct: 70 }],
      trend: { expenseChangePct: 5, daysElapsedPct: 50, overBudgetCategories: [] }
    })
  });
  assert.equal(sumRes.status, 200);
  const sumJson = await sumRes.json();
  assert.equal(sumJson.headline, 'Makan mendominasi 55% pengeluaran.');
  assert.equal(JSON.parse(upstreamCalls[0].init.body).generationConfig.maxOutputTokens, 1000);

  const anomRes = await win.fetch('/api/ai/anomaly', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-ai-consent': '1' },
    body: JSON.stringify({
      consentAccepted: true,
      period: '2026-11',
      findings: [{ category: 'Jajan', changePct: 40, sharePct: 25, direction: 'naik' }]
    })
  });
  assert.equal(anomRes.status, 200);
  const anomJson = await anomRes.json();
  assert.equal(anomJson.explanations[0].category, 'Jajan');
  assert.equal(JSON.parse(upstreamCalls[1].init.body).generationConfig.maxOutputTokens, 1200);

  // Non-AI fetch tetap diteruskan ke fetch asli
  const otherRes = await win.fetch('./manifest.webmanifest');
  assert.equal(otherRes.status, 200);
  assert.equal(upstreamCalls[2].url, './manifest.webmanifest');
});

test('ai-client menangani window.fetch bertipe getter-only (configurable maupun non-configurable) tanpa error', async () => {
  const code = fs.readFileSync(path.join(__dirname, '..', 'ai-client.js'), 'utf8');
  const mkSandbox = () => {
    const store = new Map([['celengan_gemini_api_key', 'AIzaSyGetterTest']]);
    const baseFetch = async () => new Response(JSON.stringify({ ok: true }), { status: 200 });
    const sb = {
      window: null,
      localStorage: {
        getItem: k => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: k => store.delete(k)
      },
      location: { href: 'https://example.test/' },
      Response, Headers, URL, AbortController, setTimeout, clearTimeout, Promise, JSON, Object, Array, String, Number, Math, Error
    };
    sb.window = sb;
    return { sb, baseFetch };
  };

  // Case 1: getter-only + configurable: true (seperti proxy Window pada beberapa browser/iframe)
  const c1 = mkSandbox();
  Object.defineProperty(c1.sb, 'fetch', { get: () => c1.baseFetch, configurable: true, enumerable: true });
  vm.runInNewContext(code, c1.sb, { filename: 'ai-client.js' });
  const r1 = await c1.sb.fetch('/api/ai/status');
  assert.equal(r1.status, 200);
  assert.equal((await r1.json()).available, true);

  // Case 2: getter-only + configurable: false -> tidak crash dan tetap menyediakan CelenganAIClient.fetch
  const c2 = mkSandbox();
  Object.defineProperty(c2.sb, 'fetch', { get: () => c2.baseFetch, configurable: false, enumerable: true });
  vm.runInNewContext(code, c2.sb, { filename: 'ai-client.js' });
  const r2 = await c2.sb.CelenganAIClient.fetch('/api/ai/status');
  assert.equal(r2.status, 200);
  assert.equal((await r2.json()).available, true);

  // Case 3: fetch didefinisikan sebagai getter-only pada Window.prototype (bukan own property)
  const c3 = mkSandbox();
  const proto = {};
  Object.defineProperty(proto, 'fetch', { get: () => c3.baseFetch, configurable: false, enumerable: true });
  const winWithProto = Object.create(proto);
  Object.assign(winWithProto, c3.sb);
  winWithProto.window = winWithProto;
  vm.runInNewContext(code, winWithProto, { filename: 'ai-client.js' });
  const r3 = await winWithProto.fetch('/api/ai/status');
  assert.equal(r3.status, 200);
  assert.equal((await r3.json()).available, true);
});

