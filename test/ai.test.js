const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const {
  normalizeAiConfig,
  stripSensitiveTokens,
  validateCategorizeInput,
  validateSummaryInput,
  validateAnomalyInput,
  validateCategorizeResponse,
  validateSummaryResponse,
  validateAnomalyResponse,
  computeCategoryAnomalies,
  createRateLimiter
} = require('../lib/ai-logic');
const { createApp } = require('../server');
const aiReal = require('../ai');

test('normalizeAiConfig mengaktifkan AI secara default sambil mempertahankan pilihan nonaktif pengguna lama', () => {
  // Pengguna baru / data lama sebelum ada pengaturan AI
  assert.deepEqual(normalizeAiConfig(undefined), {
    aiEnabled: true,
    aiConsentAccepted: false,
    aiUserChoice: null
  });
  assert.deepEqual(normalizeAiConfig({ theme: 'dark' }), {
    aiEnabled: true,
    aiConsentAccepted: false,
    aiUserChoice: null
  });

  // Pengguna lama v48 yang belum pernah mengubah pengaturan (hanya mewarisi default lama false)
  assert.deepEqual(normalizeAiConfig({ aiEnabled: false, aiConsentAccepted: false }), {
    aiEnabled: true,
    aiConsentAccepted: false,
    aiUserChoice: null
  });

  // Pengguna lama v48 yang sempat menyetujui lalu mematikan AI -> tetap nonaktif
  assert.deepEqual(normalizeAiConfig({ aiEnabled: false, aiConsentAccepted: true }), {
    aiEnabled: false,
    aiConsentAccepted: true,
    aiUserChoice: 'disabled'
  });

  // Pengguna yang sudah eksplisit memilih nonaktif -> tidak pernah ditimpa
  assert.deepEqual(normalizeAiConfig({ aiEnabled: false, aiConsentAccepted: false, aiUserChoice: 'disabled' }), {
    aiEnabled: false,
    aiConsentAccepted: false,
    aiUserChoice: 'disabled'
  });
  assert.deepEqual(normalizeAiConfig({ aiEnabled: true, aiConsentAccepted: true, aiUserChoice: 'disabled' }), {
    aiEnabled: false,
    aiConsentAccepted: true,
    aiUserChoice: 'disabled'
  });

  // Pengguna yang sudah menyetujui -> tetap aktif
  assert.deepEqual(normalizeAiConfig({ aiEnabled: true, aiConsentAccepted: true, aiUserChoice: 'enabled' }), {
    aiEnabled: true,
    aiConsentAccepted: true,
    aiUserChoice: 'enabled'
  });
});

test('stripSensitiveTokens menghapus nominal, no rekening, dan tag @/#/~', () => {
  const cleaned = stripSensitiveTokens('beli kopi kenangan Rp 35.000 @jago #jajan norek 1234567890');
  assert.equal(cleaned, 'beli kopi kenangan norek');
});

test('validateCategorizeInput menolak tanpa persetujuan dan menerima input bersih', () => {
  const noConsent = validateCategorizeInput({
    consentAccepted: false,
    description: 'beli bensin',
    categories: [{ id: 'c1', name: 'BENSIN' }]
  });
  assert.equal(noConsent.ok, false);
  assert.equal(noConsent.status, 403);

  const ok = validateCategorizeInput({
    consentAccepted: true,
    description: 'beli pertalite 30rb @tunai',
    categories: [{ id: 'c1', name: 'BENSIN' }, { id: 'c2', name: 'Makan & Minum' }]
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.description, 'beli pertalite');
  assert.equal(ok.value.categories.length, 2);
});

test('validateCategorizeResponse menolak kategori di luar daftar dan JSON rusak', () => {
  const cats = [{ id: 'k1', name: 'BENSIN' }, { id: 'k2', name: 'Jajan' }];
  assert.equal(validateCategorizeResponse('bukan json', cats), null);
  assert.equal(validateCategorizeResponse('{"categoryId":"hack","categoryName":"Asing"}', cats), null);

  const valid = validateCategorizeResponse('```json\n{"categoryId":"k2","categoryName":"Jajan","confidence":"TINGGI","reason":"Cocok untuk minuman ringan"}\n```', cats);
  assert.deepEqual(valid, {
    categoryId: 'k2',
    categoryName: 'Jajan',
    confidence: 'tinggi',
    reason: 'Cocok untuk minuman ringan'
  });
});

test('validateSummaryResponse & validateAnomalyResponse memvalidasi skema ketat', () => {
  assert.equal(validateSummaryResponse('{}'), null);
  assert.equal(validateSummaryResponse('<html>bad</html>'), null);
  const sumOk = validateSummaryResponse(JSON.stringify({
    headline: 'Pengeluaran bulan ini didominasi kebutuhan makan.',
    highlights: ['Makan & Minum sebesar 45%.', 'Jajan turun 10%.'],
    tip: 'Pertahankan pos makan tetap di bawah batas.'
  }));
  assert.equal(sumOk.highlights.length, 2);

  assert.equal(validateAnomalyResponse(JSON.stringify({ summary: 'Ada kenaikan', explanations: [] })), null);
  const anomOk = validateAnomalyResponse(JSON.stringify({
    summary: 'Ada lonjakan di 1 kategori.',
    explanations: [{ category: 'Jajan', note: 'Naik dibanding rata-rata sebelumnya.' }]
  }));
  assert.equal(anomOk.explanations[0].category, 'Jajan');
});

test('computeCategoryAnomalies menghitung selisih secara deterministik', () => {
  const categories = [
    { id: 'c1', name: 'Jajan', icon: '🍹', kind: 'expense' },
    { id: 'c2', name: 'Makan', icon: '🍽️', kind: 'expense' },
    { id: 'c3', name: 'Gaji', icon: '💼', kind: 'income' }
  ];
  const transactions = [
    { id: 't1', type: 'expense', categoryId: 'c1', amount: 100000, date: '2026-08-10T10:00' },
    { id: 't2', type: 'expense', categoryId: 'c1', amount: 100000, date: '2026-09-10T10:00' },
    { id: 't3', type: 'expense', categoryId: 'c1', amount: 100000, date: '2026-10-10T10:00' },
    { id: 't4', type: 'expense', categoryId: 'c1', amount: 220000, date: '2026-11-10T10:00' },
    { id: 't5', type: 'expense', categoryId: 'c2', amount: 500000, date: '2026-10-10T10:00' },
    { id: 't6', type: 'expense', categoryId: 'c2', amount: 510000, date: '2026-11-10T10:00' }
  ];
  const res = computeCategoryAnomalies({ transactions, categories, period: '2026-11' });
  assert.equal(res.length, 1);
  assert.equal(res[0].category, 'Jajan');
  assert.equal(res[0].avgPrevAmount, 100000);
  assert.equal(res[0].diffAmount, 120000);
  assert.equal(res[0].changePct, 120);
  assert.equal(res[0].direction, 'naik');
});

test('createRateLimiter membatasi per menit dan per hari', () => {
  let now = 1000000;
  const rl = createRateLimiter({ maxPerMinute: 2, maxPerDay: 3, nowFn: () => now });
  assert.equal(rl.check('1.2.3.4').allowed, true);
  assert.equal(rl.check('1.2.3.4').allowed, true);
  const third = rl.check('1.2.3.4');
  assert.equal(third.allowed, false);
  assert.equal(third.reason, 'minute_limit');

  now += 61000;
  assert.equal(rl.check('1.2.3.4').allowed, true);
  const fourth = rl.check('1.2.3.4');
  assert.equal(fourth.allowed, false);
  assert.equal(fourth.reason, 'daily_limit');
});

function requestJson(server, method, urlPath, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: '127.0.0.1',
      port: addr.port,
      path: urlPath,
      method,
      headers: {
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
        ...headers
      }
    }, res => {
      let buf = '';
      res.on('data', chunk => { buf += chunk; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, json: JSON.parse(buf) }); }
        catch { resolve({ status: res.statusCode, raw: buf }); }
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

test('Endpoint server menangani GEMINI_API_KEY kosong, consent wajib, rate limit, dan kuota habis', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = '';
  const appNoKey = createApp({ aiService: aiReal, rateLimiter: createRateLimiter({ maxPerMinute: 2, maxPerDay: 5 }) });
  const srv1 = appNoKey.listen(0);
  try {
    const st = await requestJson(srv1, 'GET', '/api/ai/status');
    assert.equal(st.status, 200);
    assert.equal(st.json.available, false);
    assert.equal(st.json.reason, 'not_configured');

    const noConsent = await requestJson(srv1, 'POST', '/api/ai/categorize', {}, {
      consentAccepted: false,
      description: 'beli nasi',
      categories: [{ id: 'k1', name: 'Makan & Minum' }]
    });
    assert.equal(noConsent.status, 403);

    const noKeyCall = await requestJson(srv1, 'POST', '/api/ai/categorize', { 'x-ai-consent': '1' }, {
      consentAccepted: true,
      description: 'beli nasi',
      categories: [{ id: 'k1', name: 'Makan & Minum' }]
    });
    assert.equal(noKeyCall.status, 503);
    assert.match(noKeyCall.json.error, /Saran tidak tersedia/);

    const second = await requestJson(srv1, 'POST', '/api/ai/categorize', { 'x-ai-consent': '1' }, {
      consentAccepted: true,
      description: 'beli kopi',
      categories: [{ id: 'k1', name: 'Jajan' }]
    });
    assert.equal(second.status, 503);

    // Permintaan ke-3 dalam 1 menit terkena rate limit 429
    const limited = await requestJson(srv1, 'POST', '/api/ai/categorize', { 'x-ai-consent': '1' }, {
      consentAccepted: true,
      description: 'beli teh',
      categories: [{ id: 'k1', name: 'Jajan' }]
    });
    assert.equal(limited.status, 429);
    assert.match(limited.json.error, /coba lagi nanti/);
  } finally {
    srv1.close();
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
  }
});

test('Endpoint server menangani simulasi kuota habis dan respons tidak valid dengan aman', async () => {
  const mockAi = {
    isConfigured: () => true,
    categorizeExpense: async () => ({ ok: false, status: 429, code: 'quota_exceeded', message: 'Saran AI sedang tidak tersedia, coba lagi nanti.' }),
    summarizeMonth: async () => ({ ok: true, data: { headline: 'Stabil.', highlights: ['Makan 50%'], tip: 'Bagus.' } }),
    explainAnomalies: async () => ({ ok: false, status: 502, code: 'invalid_response', message: 'Penjelasan AI sedang tidak tersedia, coba lagi nanti.' })
  };
  const appMock = createApp({ aiService: mockAi, rateLimiter: createRateLimiter({ maxPerMinute: 10, maxPerDay: 20 }) });
  const srv2 = appMock.listen(0);
  try {
    const q = await requestJson(srv2, 'POST', '/api/ai/categorize', { 'x-ai-consent': '1' }, {
      consentAccepted: true,
      description: 'kopi susu',
      categories: [{ id: 'k1', name: 'Jajan' }]
    });
    assert.equal(q.status, 429);
    assert.equal(q.json.code, 'quota_exceeded');

    const sum = await requestJson(srv2, 'POST', '/api/ai/summary', { 'x-ai-consent': '1' }, {
      consentAccepted: true,
      period: '2026-11',
      categories: [{ name: 'Makan & Minum', sharePct: 50, vsPrevPct: 5, vsBudgetPct: 60 }],
      trend: { expenseChangePct: 5, daysElapsedPct: 50, overBudgetCategories: [] }
    });
    assert.equal(sum.status, 200);
    assert.equal(sum.json.headline, 'Stabil.');

    const anom = await requestJson(srv2, 'POST', '/api/ai/anomaly', { 'x-ai-consent': '1' }, {
      consentAccepted: true,
      period: '2026-11',
      findings: [{ category: 'Jajan', changePct: 120, sharePct: 30, direction: 'naik' }]
    });
    assert.equal(anom.status, 502);
  } finally {
    srv2.close();
  }
});
