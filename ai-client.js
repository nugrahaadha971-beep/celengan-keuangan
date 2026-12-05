(function (global) {
  'use strict';

  var STORAGE_KEY = 'celengan_gemini_api_key';
  var GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models/';
  var ALLOWED_CONFIDENCE = { tinggi: true, sedang: true, rendah: true };

  var AI_MODELS = {
    categorize: {
      model: 'gemini-3.1-flash-lite',
      timeoutMs: 6000,
      maxOutputTokens: 250
    },
    summary: {
      model: 'gemini-4-hydrogen',
      timeoutMs: 15000,
      maxOutputTokens: 1000,
      thinkingLevel: 'LOW'
    },
    anomaly: {
      model: 'gemini-4-hydrogen',
      timeoutMs: 25000,
      maxOutputTokens: 1200,
      thinkingLevel: 'LOW'
    }
  };

  var CelenganAIKey = {
    get: function () {
      try {
        var val = global.localStorage ? global.localStorage.getItem(STORAGE_KEY) : '';
        return typeof val === 'string' ? val.trim() : '';
      } catch (_) {
        return '';
      }
    },
    set: function (key) {
      var trimmed = String(key == null ? '' : key).trim();
      try {
        if (!global.localStorage) return trimmed;
        if (!trimmed) {
          global.localStorage.removeItem(STORAGE_KEY);
          return '';
        }
        global.localStorage.setItem(STORAGE_KEY, trimmed);
        return trimmed;
      } catch (_) {
        return '';
      }
    },
    remove: function () {
      try {
        if (global.localStorage) {
          global.localStorage.removeItem(STORAGE_KEY);
        }
      } catch (_) {}
    }
  };

  global.CelenganAIKey = CelenganAIKey;

  function stripSensitiveTokens(text) {
    return String(text || '')
      .replace(/(?<![\p{L}\d])(?:rp\.?\s*)?\d+(?:[.,]\d+)*\s*(?:jt|juta|rb|ribu|k)?(?![\p{L}\d])/giu, ' ')
      .replace(/\d{5,}/g, ' ')
      .replace(/[@#~+][\p{L}\d_-]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function safeParseJson(raw) {
    if (raw && typeof raw === 'object') return raw;
    if (typeof raw !== 'string') return null;
    var txt = raw.trim();
    var fence = /^```(?:json)?\s*([\s\S]*?)```$/i.exec(txt);
    if (fence) txt = fence[1].trim();
    try {
      return JSON.parse(txt);
    } catch (_) {
      var firstBrace = txt.indexOf('{');
      var lastBrace = txt.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        try {
          return JSON.parse(txt.slice(firstBrace, lastBrace + 1));
        } catch (_2) {
          return null;
        }
      }
      return null;
    }
  }

  function clampPct(n, min, max) {
    if (min === undefined) min = -999;
    if (max === undefined) max = 999;
    var v = Number(n);
    if (!Number.isFinite(v)) return null;
    return Math.round(Math.max(min, Math.min(max, v)));
  }

  function validateCategorizeInput(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return { ok: false, error: 'Permintaan tidak valid.' };
    }
    if (body.consentAccepted !== true) {
      return { ok: false, status: 403, code: 'consent_required', error: 'Fitur AI belum diaktifkan di Pengaturan.' };
    }
    var rawDesc = typeof body.description === 'string' ? body.description.trim() : '';
    var description = stripSensitiveTokens(rawDesc).slice(0, 120);
    if (description.length < 2) {
      return { ok: false, error: 'Deskripsi minimal 2 karakter.' };
    }
    if (!Array.isArray(body.categories) || body.categories.length === 0 || body.categories.length > 60) {
      return { ok: false, error: 'Daftar kategori tidak valid.' };
    }
    var categories = [];
    var seen = Object.create(null);
    for (var i = 0; i < body.categories.length; i++) {
      var c = body.categories[i];
      if (!c || typeof c !== 'object') continue;
      var id = typeof c.id === 'string' ? c.id.trim().slice(0, 40) : '';
      var name = typeof c.name === 'string' ? c.name.trim().slice(0, 60) : '';
      if (!id || !name || seen[id]) continue;
      seen[id] = true;
      categories.push({ id: id, name: name });
    }
    if (!categories.length) {
      return { ok: false, error: 'Daftar kategori kosong.' };
    }
    return { ok: true, value: { description: description, categories: categories } };
  }

  function validateSummaryInput(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return { ok: false, error: 'Permintaan tidak valid.' };
    }
    if (body.consentAccepted !== true) {
      return { ok: false, status: 403, code: 'consent_required', error: 'Fitur AI belum diaktifkan di Pengaturan.' };
    }
    var period = typeof body.period === 'string' && (/^\d{4}-\d{2}$/.test(body.period) || body.period === 'all')
      ? body.period
      : null;
    if (!period) return { ok: false, error: 'Periode tidak valid.' };
    if (!Array.isArray(body.categories) || body.categories.length === 0 || body.categories.length > 30) {
      return { ok: false, error: 'Data kategori tidak tersedia untuk diringkas.' };
    }
    var categories = [];
    var slice = body.categories.slice(0, 12);
    for (var i = 0; i < slice.length; i++) {
      var item = slice[i];
      if (!item || typeof item !== 'object') continue;
      var name = typeof item.name === 'string' ? item.name.trim().slice(0, 60) : '';
      var sharePct = clampPct(item.sharePct, 0, 100);
      if (!name || sharePct === null) continue;
      categories.push({
        name: name,
        sharePct: sharePct,
        vsPrevPct: item.vsPrevPct == null ? null : clampPct(item.vsPrevPct, -100, 999),
        vsBudgetPct: item.vsBudgetPct == null ? null : clampPct(item.vsBudgetPct, 0, 999)
      });
    }
    if (!categories.length) {
      return { ok: false, error: 'Belum ada kategori pengeluaran untuk diringkas.' };
    }
    var t = body.trend && typeof body.trend === 'object' ? body.trend : {};
    var overBudget = Array.isArray(t.overBudgetCategories)
      ? t.overBudgetCategories
          .filter(function (x) { return typeof x === 'string' && x.trim(); })
          .slice(0, 10)
          .map(function (x) { return x.trim().slice(0, 60); })
      : [];
    return {
      ok: true,
      value: {
        period: period,
        categories: categories,
        trend: {
          expenseChangePct: t.expenseChangePct == null ? null : clampPct(t.expenseChangePct, -100, 999),
          daysElapsedPct: t.daysElapsedPct == null ? null : clampPct(t.daysElapsedPct, 0, 100),
          overBudgetCategories: overBudget
        }
      }
    };
  }

  function validateAnomalyInput(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return { ok: false, error: 'Permintaan tidak valid.' };
    }
    if (body.consentAccepted !== true) {
      return { ok: false, status: 403, code: 'consent_required', error: 'Fitur AI belum diaktifkan di Pengaturan.' };
    }
    var period = typeof body.period === 'string' && /^\d{4}-\d{2}$/.test(body.period) ? body.period : null;
    if (!period) return { ok: false, error: 'Periode harus berbentuk YYYY-MM.' };
    if (!Array.isArray(body.findings) || body.findings.length === 0 || body.findings.length > 15) {
      return { ok: false, error: 'Tidak ada temuan anomali untuk dijelaskan.' };
    }
    var findings = [];
    var slice = body.findings.slice(0, 10);
    for (var i = 0; i < slice.length; i++) {
      var f = slice[i];
      if (!f || typeof f !== 'object') continue;
      var category = typeof f.category === 'string' ? f.category.trim().slice(0, 60) : '';
      var changePct = clampPct(f.changePct, -100, 999);
      var sharePct = clampPct(f.sharePct, 0, 100);
      var direction = f.direction === 'turun' ? 'turun' : f.direction === 'naik' ? 'naik' : null;
      if (!category || changePct === null || sharePct === null || !direction) continue;
      findings.push({ category: category, changePct: changePct, sharePct: sharePct, direction: direction });
    }
    if (!findings.length) {
      return { ok: false, error: 'Format temuan anomali tidak valid.' };
    }
    return { ok: true, value: { period: period, findings: findings } };
  }

  function validateCategorizeResponse(raw, allowedCategories) {
    var obj = safeParseJson(raw);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    var byId = Object.create(null);
    var byName = Object.create(null);
    for (var i = 0; i < allowedCategories.length; i++) {
      var c = allowedCategories[i];
      byId[c.id] = c;
      byName[c.name.toLowerCase()] = c;
    }
    var match = typeof obj.categoryId === 'string' ? byId[obj.categoryId.trim()] : null;
    if (!match && typeof obj.categoryName === 'string') {
      match = byName[obj.categoryName.trim().toLowerCase()] || null;
    }
    if (!match) return null;
    var confRaw = typeof obj.confidence === 'string' ? obj.confidence.trim().toLowerCase() : 'sedang';
    var confidence = ALLOWED_CONFIDENCE[confRaw] ? confRaw : 'sedang';
    var reason = typeof obj.reason === 'string' ? obj.reason.trim().slice(0, 140) : '';
    return {
      categoryId: match.id,
      categoryName: match.name,
      confidence: confidence,
      reason: reason
    };
  }

  function validateSummaryResponse(raw) {
    var obj = safeParseJson(raw);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    var headline = typeof obj.headline === 'string' ? obj.headline.trim().slice(0, 200) : '';
    if (!headline) return null;
    var highlights = Array.isArray(obj.highlights)
      ? obj.highlights
          .filter(function (x) { return typeof x === 'string' && x.trim(); })
          .slice(0, 4)
          .map(function (x) { return x.trim().slice(0, 200); })
      : [];
    var tip = typeof obj.tip === 'string' ? obj.tip.trim().slice(0, 220) : '';
    if (!highlights.length && !tip) return null;
    return { headline: headline, highlights: highlights, tip: tip };
  }

  function validateAnomalyResponse(raw) {
    var obj = safeParseJson(raw);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    var summary = typeof obj.summary === 'string' ? obj.summary.trim().slice(0, 240) : '';
    if (!summary) return null;
    var explanations = Array.isArray(obj.explanations)
      ? obj.explanations
          .filter(function (x) {
            return x && typeof x === 'object' && typeof x.category === 'string' && typeof x.note === 'string' && x.category.trim() && x.note.trim();
          })
          .slice(0, 8)
          .map(function (x) {
            return { category: x.category.trim().slice(0, 60), note: x.note.trim().slice(0, 220) };
          })
      : [];
    if (!explanations.length) return null;
    return { summary: summary, explanations: explanations };
  }

  if (typeof global.fetch !== 'function') {
    return;
  }

  var origFetch = global.fetch.bind(global);

  function jsonResponse(status, data) {
    return new Response(JSON.stringify(data), {
      status: status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      }
    });
  }

  function matchAiEndpoint(input) {
    var raw = typeof input === 'string'
      ? input
      : (input && typeof input === 'object' && typeof input.url === 'string' ? input.url : '');
    if (!raw) return null;
    if (raw.indexOf('/api/ai/') === 0) {
      return raw.split('?')[0];
    }
    try {
      var base = (global.location && global.location.href) || 'http://localhost/';
      var u = new URL(raw, base);
      if (u.hostname === 'generativelanguage.googleapis.com') return null;
      if (u.pathname.indexOf('/api/ai/') === 0) {
        return u.pathname;
      }
    } catch (_) {}
    return null;
  }

  function getHeader(input, init, name) {
    var target = String(name || '').toLowerCase();
    var sources = [];
    if (init && init.headers) sources.push(init.headers);
    if (input && typeof input === 'object' && input.headers) sources.push(input.headers);
    for (var i = 0; i < sources.length; i++) {
      var h = sources[i];
      if (typeof Headers !== 'undefined' && h instanceof Headers) {
        var hv = h.get(target);
        if (hv !== null) return hv;
      } else if (Array.isArray(h)) {
        for (var j = 0; j < h.length; j++) {
          if (h[j] && String(h[j][0] || '').toLowerCase() === target) {
            return String(h[j][1] || '');
          }
        }
      } else if (h && typeof h === 'object') {
        var keys = Object.keys(h);
        for (var k = 0; k < keys.length; k++) {
          if (keys[k].toLowerCase() === target) {
            return String(h[keys[k]] || '');
          }
        }
      }
    }
    return '';
  }

  async function readJsonBody(input, init) {
    var rawText = '';
    if (init && typeof init.body === 'string') {
      rawText = init.body;
    } else if (input && typeof input === 'object' && typeof input.clone === 'function') {
      try {
        rawText = await input.clone().text();
      } catch (_) {
        rawText = '';
      }
    }
    if (!rawText) return { ok: false, error: 'Format JSON tidak valid.' };
    try {
      return { ok: true, data: JSON.parse(rawText) };
    } catch (_) {
      return { ok: false, error: 'Format JSON tidak valid.' };
    }
  }

  function extractResponseText(apiJson) {
    var parts = apiJson &&
      apiJson.candidates &&
      apiJson.candidates[0] &&
      apiJson.candidates[0].content &&
      apiJson.candidates[0].content.parts;
    if (!Array.isArray(parts)) return '';
    var textParts = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p && !p.thought && typeof p.text === 'string') {
        textParts.push(p.text);
      }
    }
    if (textParts.length) return textParts.join('');
    var fallback = [];
    for (var j = 0; j < parts.length; j++) {
      if (parts[j] && typeof parts[j].text === 'string') {
        fallback.push(parts[j].text);
      }
    }
    return fallback.join('');
  }

  function classifyHttpError(status, message) {
    var msg = String(message || '');
    if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)) {
      return {
        status: 429,
        code: 'quota_exceeded',
        message: 'Saran AI sedang tidak tersedia, coba lagi nanti.'
      };
    }
    if (status === 400 || status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
      return {
        status: 503,
        code: 'auth_error',
        message: 'Saran AI sedang tidak tersedia, coba lagi nanti.'
      };
    }
    return {
      status: 503,
      code: 'unavailable',
      message: 'Saran tidak tersedia saat ini. Anda tetap bisa memilih kategori sendiri.'
    };
  }

  async function callGeminiOnce(cfg, apiKey, systemInstruction, prompt, responseSchema) {
    var url = GEMINI_BASE_URL + encodeURIComponent(cfg.model) + ':generateContent?key=' + encodeURIComponent(apiKey);
    var generationConfig = {
      responseMimeType: 'application/json',
      maxOutputTokens: cfg.maxOutputTokens,
      responseSchema: responseSchema
    };
    if (cfg.thinkingLevel) {
      generationConfig.thinkingConfig = { thinkingLevel: cfg.thinkingLevel };
    }
    var payload = {
      systemInstruction: {
        parts: [{ text: systemInstruction }]
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: prompt }]
        }
      ],
      generationConfig: generationConfig
    };

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = null;
    if (controller) {
      timer = setTimeout(function () {
        controller.abort();
      }, cfg.timeoutMs);
    }

    try {
      var res = await origFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller ? controller.signal : undefined
      });
      var json = await res.json().catch(function () { return null; });
      if (!res.ok) {
        var apiMsg = json && json.error && json.error.message ? json.error.message : ('HTTP ' + res.status);
        var info = classifyHttpError(res.status, apiMsg);
        var err = new Error(apiMsg);
        err.aiInfo = info;
        throw err;
      }
      return extractResponseText(json);
    } catch (err) {
      if (err && err.name === 'AbortError') {
        var te = new Error('AI request timed out');
        te.aiInfo = {
          status: 504,
          code: 'timeout',
          message: 'Saran tidak tersedia saat ini. Anda tetap bisa memilih kategori sendiri.'
        };
        throw te;
      }
      if (!err.aiInfo) {
        err.aiInfo = {
          status: 503,
          code: 'unavailable',
          message: 'Saran tidak tersedia saat ini. Anda tetap bisa memilih kategori sendiri.'
        };
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function callGeminiWithRetry(cfg, apiKey, systemInstruction, prompt, responseSchema) {
    try {
      return await callGeminiOnce(cfg, apiKey, systemInstruction, prompt, responseSchema);
    } catch (err) {
      if (err && err.aiInfo && err.aiInfo.code === 'unavailable') {
        await new Promise(function (r) { setTimeout(r, 400); });
        return await callGeminiOnce(cfg, apiKey, systemInstruction, prompt, responseSchema);
      }
      throw err;
    }
  }

  async function handleCategorize(body, apiKey) {
    var check = validateCategorizeInput(body);
    if (!check.ok) {
      return jsonResponse(check.status || 400, { code: check.code, error: check.error });
    }
    var val = check.value;
    var catList = val.categories.map(function (c) { return '- ' + c.id + ': ' + c.name; }).join('\n');
    var prompt = 'Deskripsi pengeluaran: "' + val.description + '"\n\nDaftar kategori yang tersedia:\n' + catList + '\n\nPilih satu kategori yang paling cocok.';
    var systemInstruction = 'Kamu asisten pengelompokan pengeluaran pribadi berbahasa Indonesia. Pilih tepat satu kategori dari daftar yang diberikan. Kembalikan JSON singkat saja (alasan maksimal 12 kata).';
    var schema = {
      type: 'OBJECT',
      properties: {
        categoryId: { type: 'STRING', description: 'ID kategori persis seperti di daftar.' },
        categoryName: { type: 'STRING', description: 'Nama kategori persis seperti di daftar.' },
        confidence: { type: 'STRING', description: 'tinggi, sedang, atau rendah.' },
        reason: { type: 'STRING', description: 'Alasan singkat dalam bahasa Indonesia (maks 12 kata).' }
      },
      required: ['categoryId', 'categoryName', 'confidence', 'reason']
    };

    try {
      var rawText = await callGeminiWithRetry(AI_MODELS.categorize, apiKey, systemInstruction, prompt, schema);
      var parsed = validateCategorizeResponse(rawText, val.categories);
      if (!parsed) {
        return jsonResponse(502, {
          code: 'invalid_response',
          error: 'Saran tidak tersedia saat ini. Anda tetap bisa memilih kategori sendiri.'
        });
      }
      return jsonResponse(200, parsed);
    } catch (err) {
      var info = (err && err.aiInfo) || {
        status: 503,
        code: 'unavailable',
        message: 'Saran tidak tersedia saat ini. Anda tetap bisa memilih kategori sendiri.'
      };
      return jsonResponse(info.status, { code: info.code, error: info.message });
    }
  }

  async function handleSummary(body, apiKey) {
    var check = validateSummaryInput(body);
    if (!check.ok) {
      return jsonResponse(check.status || 400, { code: check.code, error: check.error });
    }
    var val = check.value;
    var lines = val.categories.map(function (c) {
      var parts = [c.name + ': porsi ' + c.sharePct + '%'];
      if (c.vsPrevPct !== null) parts.push('vs bulan lalu ' + (c.vsPrevPct >= 0 ? '+' : '') + c.vsPrevPct + '%');
      if (c.vsBudgetPct !== null) parts.push('terpakai ' + c.vsBudgetPct + '% dari anggaran');
      return '- ' + parts.join(', ');
    }).join('\n');

    var changeLabel = val.trend.expenseChangePct == null
      ? 'belum ada pembanding'
      : (val.trend.expenseChangePct >= 0 ? '+' : '') + val.trend.expenseChangePct + '%';
    var overLabel = val.trend.overBudgetCategories.length
      ? val.trend.overBudgetCategories.join(', ')
      : 'tidak ada';
    var prompt = 'Periode: ' + val.period + '\nPerubahan total pengeluaran vs bulan lalu: ' + changeLabel + '\nKategori melewati anggaran: ' + overLabel + '\n\nKomposisi kategori (persentase saja):\n' + lines;
    var systemInstruction = 'Kamu membantu pengguna memahami pola pengeluarannya dalam bahasa Indonesia sehari-hari yang ramah, singkat, dan tidak menghakimi. Jangan mengarang angka atau nominal Rupiah baru; gunakan hanya persentase dan nama kategori dari data yang diberikan. Buat 1 headline singkat (maks 18 kata), 2-3 poin sorotan singkat, dan 1 saran praktis singkat.';
    var schema = {
      type: 'OBJECT',
      properties: {
        headline: { type: 'STRING', description: 'Ringkasan utama 1 kalimat.' },
        highlights: { type: 'ARRAY', items: { type: 'STRING' }, description: '2-3 poin utama pola kategori.' },
        tip: { type: 'STRING', description: '1 saran praktis singkat.' }
      },
      required: ['headline', 'highlights', 'tip']
    };

    try {
      var rawText = await callGeminiWithRetry(AI_MODELS.summary, apiKey, systemInstruction, prompt, schema);
      var parsed = validateSummaryResponse(rawText);
      if (!parsed) {
        return jsonResponse(502, {
          code: 'invalid_response',
          error: 'Ringkasan AI sedang tidak tersedia, coba lagi nanti.'
        });
      }
      return jsonResponse(200, parsed);
    } catch (err) {
      var info = (err && err.aiInfo) || { status: 503, code: 'unavailable' };
      return jsonResponse(info.status, {
        code: info.code,
        error: 'Saran AI sedang tidak tersedia, coba lagi nanti.'
      });
    }
  }

  async function handleAnomaly(body, apiKey) {
    var check = validateAnomalyInput(body);
    if (!check.ok) {
      return jsonResponse(check.status || 400, { code: check.code, error: check.error });
    }
    var val = check.value;
    var lines = val.findings.map(function (f) {
      return '- ' + f.category + ': ' + f.direction + ' ' + Math.abs(f.changePct) + '% dibanding rata-rata bulan sebelumnya (porsi ' + f.sharePct + '% bulan ini)';
    }).join('\n');
    var prompt = 'Periode: ' + val.period + '\nTemuan perubahan pengeluaran yang sudah dihitung aplikasi:\n' + lines;
    var systemInstruction = 'Kamu menjelaskan temuan perubahan pengeluaran dalam bahasa Indonesia yang jelas, netral, dan membantu. Gunakan hanya temuan dan angka persentase yang diberikan; jangan menghitung ulang atau mengarang nominal uang. Berikan 1 ringkasan singkat (maks 20 kata) dan penjelasan singkat per kategori.';
    var schema = {
      type: 'OBJECT',
      properties: {
        summary: { type: 'STRING', description: 'Ringkasan 1 kalimat dari semua temuan.' },
        explanations: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              category: { type: 'STRING' },
              note: { type: 'STRING', description: 'Penjelasan dan langkah cek singkat (maks 25 kata).' }
            },
            required: ['category', 'note']
          }
        }
      },
      required: ['summary', 'explanations']
    };

    try {
      var rawText = await callGeminiWithRetry(AI_MODELS.anomaly, apiKey, systemInstruction, prompt, schema);
      var parsed = validateAnomalyResponse(rawText);
      if (!parsed) {
        return jsonResponse(502, {
          code: 'invalid_response',
          error: 'Penjelasan AI sedang tidak tersedia, coba lagi nanti.'
        });
      }
      return jsonResponse(200, parsed);
    } catch (err) {
      var info = (err && err.aiInfo) || { status: 503, code: 'unavailable' };
      return jsonResponse(info.status, {
        code: info.code,
        error: 'Saran AI sedang tidak tersedia, coba lagi nanti.'
      });
    }
  }

  async function wrappedFetch(input, init) {
    var pathname = matchAiEndpoint(input);
    if (!pathname) {
      return origFetch(input, init);
    }

    var method = String((init && init.method) || (input && typeof input === 'object' && input.method) || 'GET').toUpperCase();

    if (pathname === '/api/ai/status' && method === 'GET') {
      var available = CelenganAIKey.get().length > 0;
      return jsonResponse(200, {
        available: available,
        reason: available ? 'ok' : 'not_configured',
        freeTierNotice: true,
        features: {
          categorize: available,
          summary: available,
          anomaly: available
        }
      });
    }

    if (method !== 'POST') {
      return jsonResponse(404, { error: 'Endpoint tidak ditemukan.' });
    }

    if (getHeader(input, init, 'x-ai-consent') !== '1') {
      return jsonResponse(403, {
        code: 'consent_required',
        error: 'Aktifkan fitur AI di Pengaturan terlebih dahulu.'
      });
    }

    var parsedBody = await readJsonBody(input, init);
    if (!parsedBody.ok) {
      return jsonResponse(400, { error: parsedBody.error });
    }

    var apiKey = CelenganAIKey.get();
    if (!apiKey) {
      return jsonResponse(503, {
        code: 'not_configured',
        error: pathname === '/api/ai/categorize'
          ? 'Saran tidak tersedia saat ini. Anda tetap bisa memilih kategori sendiri.'
          : 'Saran AI sedang tidak tersedia, coba lagi nanti.'
      });
    }

    if (pathname === '/api/ai/categorize') {
      return handleCategorize(parsedBody.data, apiKey);
    }
    if (pathname === '/api/ai/summary') {
      return handleSummary(parsedBody.data, apiKey);
    }
    if (pathname === '/api/ai/anomaly') {
      return handleAnomaly(parsedBody.data, apiKey);
    }

    return jsonResponse(404, { error: 'Endpoint tidak ditemukan.' });
  }

  function installFetchInterceptor(wrapper) {
    try {
      var desc = Object.getOwnPropertyDescriptor(global, 'fetch');
      var proto = Object.getPrototypeOf(global);
      var pDesc = !desc && proto ? Object.getOwnPropertyDescriptor(proto, 'fetch') : null;
      var effectiveDesc = desc || pDesc;

      if (!effectiveDesc || effectiveDesc.writable) {
        try {
          global.fetch = wrapper;
          if (global.fetch === wrapper) return true;
        } catch (_) {}
      }
      if (!desc || desc.configurable) {
        Object.defineProperty(global, 'fetch', {
          value: wrapper,
          writable: true,
          configurable: true,
          enumerable: desc ? !!desc.enumerable : true
        });
        if (global.fetch === wrapper) return true;
      }
    } catch (_) {}
    try {
      var proto2 = Object.getPrototypeOf(global);
      var pDesc2 = proto2 ? Object.getOwnPropertyDescriptor(proto2, 'fetch') : null;
      if (proto2 && (!pDesc2 || pDesc2.configurable || pDesc2.writable)) {
        Object.defineProperty(proto2, 'fetch', {
          value: wrapper,
          writable: true,
          configurable: true,
          enumerable: pDesc2 ? !!pDesc2.enumerable : true
        });
        if (global.fetch === wrapper) return true;
      }
    } catch (_) {}
    return false;
  }

  installFetchInterceptor(wrappedFetch);

  global.CelenganAIClient = {
    fetch: wrappedFetch,
    safeParseJson: safeParseJson,
    stripSensitiveTokens: stripSensitiveTokens
  };
})(window);
