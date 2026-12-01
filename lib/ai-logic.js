// Logika murni AI: validasi input, batas privasi, validasi skema JSON, rate limit, dan hitungan selisih/anomali

const ALLOWED_CONFIDENCE = new Set(['tinggi', 'sedang', 'rendah']);

function stripSensitiveTokens(text) {
  return String(text || '')
    // hapus nominal (mis. 35k, 35.000, rp 50rb) dan deret angka panjang (>= 5 digit, mis. no rekening)
    .replace(/(?<![\p{L}\d])(?:rp\.?\s*)?\d+(?:[.,]\d+)*\s*(?:jt|juta|rb|ribu|k)?(?![\p{L}\d])/giu, ' ')
    .replace(/\d{5,}/g, ' ')
    .replace(/[@#~+][\p{L}\d_-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function validateCategorizeInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Permintaan tidak valid.' };
  }
  if (body.consentAccepted !== true) {
    return { ok: false, status: 403, error: 'Fitur AI belum diaktifkan di Pengaturan.' };
  }
  const rawDesc = typeof body.description === 'string' ? body.description.trim() : '';
  const description = stripSensitiveTokens(rawDesc).slice(0, 120);
  if (description.length < 2) {
    return { ok: false, error: 'Deskripsi minimal 2 karakter.' };
  }
  if (!Array.isArray(body.categories) || body.categories.length === 0 || body.categories.length > 60) {
    return { ok: false, error: 'Daftar kategori tidak valid.' };
  }
  const categories = [];
  const seen = new Set();
  for (const c of body.categories) {
    if (!c || typeof c !== 'object') continue;
    const id = typeof c.id === 'string' ? c.id.trim().slice(0, 40) : '';
    const name = typeof c.name === 'string' ? c.name.trim().slice(0, 60) : '';
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    categories.push({ id, name });
  }
  if (!categories.length) {
    return { ok: false, error: 'Daftar kategori kosong.' };
  }
  return { ok: true, value: { description, categories } };
}

function clampPct(n, min = -999, max = 999) {
  const v = Number(n);
  if (!Number.isFinite(v)) return null;
  return Math.round(Math.max(min, Math.min(max, v)));
}

function validateSummaryInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Permintaan tidak valid.' };
  }
  if (body.consentAccepted !== true) {
    return { ok: false, status: 403, error: 'Fitur AI belum diaktifkan di Pengaturan.' };
  }
  const period = typeof body.period === 'string' && (/^\d{4}-\d{2}$/.test(body.period) || body.period === 'all')
    ? body.period
    : null;
  if (!period) return { ok: false, error: 'Periode tidak valid.' };
  if (!Array.isArray(body.categories) || body.categories.length === 0 || body.categories.length > 30) {
    return { ok: false, error: 'Data kategori tidak tersedia untuk diringkas.' };
  }
  const categories = [];
  for (const item of body.categories.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue;
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 60) : '';
    const sharePct = clampPct(item.sharePct, 0, 100);
    if (!name || sharePct === null) continue;
    categories.push({
      name,
      sharePct,
      vsPrevPct: item.vsPrevPct == null ? null : clampPct(item.vsPrevPct, -100, 999),
      vsBudgetPct: item.vsBudgetPct == null ? null : clampPct(item.vsBudgetPct, 0, 999)
    });
  }
  if (!categories.length) {
    return { ok: false, error: 'Belum ada kategori pengeluaran untuk diringkas.' };
  }
  const t = body.trend && typeof body.trend === 'object' ? body.trend : {};
  const overBudget = Array.isArray(t.overBudgetCategories)
    ? t.overBudgetCategories.filter(x => typeof x === 'string' && x.trim()).slice(0, 10).map(x => x.trim().slice(0, 60))
    : [];
  return {
    ok: true,
    value: {
      period,
      categories,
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
    return { ok: false, status: 403, error: 'Fitur AI belum diaktifkan di Pengaturan.' };
  }
  const period = typeof body.period === 'string' && /^\d{4}-\d{2}$/.test(body.period) ? body.period : null;
  if (!period) return { ok: false, error: 'Periode harus berbentuk YYYY-MM.' };
  if (!Array.isArray(body.findings) || body.findings.length === 0 || body.findings.length > 15) {
    return { ok: false, error: 'Tidak ada temuan anomali untuk dijelaskan.' };
  }
  const findings = [];
  for (const f of body.findings.slice(0, 10)) {
    if (!f || typeof f !== 'object') continue;
    const category = typeof f.category === 'string' ? f.category.trim().slice(0, 60) : '';
    const changePct = clampPct(f.changePct, -100, 999);
    const sharePct = clampPct(f.sharePct, 0, 100);
    const direction = f.direction === 'turun' ? 'turun' : f.direction === 'naik' ? 'naik' : null;
    if (!category || changePct === null || sharePct === null || !direction) continue;
    findings.push({ category, changePct, sharePct, direction });
  }
  if (!findings.length) {
    return { ok: false, error: 'Format temuan anomali tidak valid.' };
  }
  return { ok: true, value: { period, findings } };
}

function safeParseJson(raw) {
  if (raw && typeof raw === 'object') return raw;
  if (typeof raw !== 'string') return null;
  let txt = raw.trim();
  // tangani jika model membungkus markdown ```json ... ```
  const fence = /^```(?:json)?\s*([\s\S]*?)```$/i.exec(txt);
  if (fence) txt = fence[1].trim();
  try {
    return JSON.parse(txt);
  } catch {
    return null;
  }
}

function validateCategorizeResponse(raw, allowedCategories) {
  const obj = safeParseJson(raw);
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const byId = new Map(allowedCategories.map(c => [c.id, c]));
  const byName = new Map(allowedCategories.map(c => [c.name.toLowerCase(), c]));
  let match = typeof obj.categoryId === 'string' ? byId.get(obj.categoryId.trim()) : null;
  if (!match && typeof obj.categoryName === 'string') {
    match = byName.get(obj.categoryName.trim().toLowerCase()) || null;
  }
  if (!match) return null;
  const confRaw = typeof obj.confidence === 'string' ? obj.confidence.trim().toLowerCase() : 'sedang';
  const confidence = ALLOWED_CONFIDENCE.has(confRaw) ? confRaw : 'sedang';
  const reason = typeof obj.reason === 'string' ? obj.reason.trim().slice(0, 140) : '';
  return {
    categoryId: match.id,
    categoryName: match.name,
    confidence,
    reason
  };
}

function validateSummaryResponse(raw) {
  const obj = safeParseJson(raw);
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const headline = typeof obj.headline === 'string' ? obj.headline.trim().slice(0, 200) : '';
  if (!headline) return null;
  const highlights = Array.isArray(obj.highlights)
    ? obj.highlights.filter(x => typeof x === 'string' && x.trim()).slice(0, 4).map(x => x.trim().slice(0, 200))
    : [];
  const tip = typeof obj.tip === 'string' ? obj.tip.trim().slice(0, 220) : '';
  if (!highlights.length && !tip) return null;
  return { headline, highlights, tip };
}

function validateAnomalyResponse(raw) {
  const obj = safeParseJson(raw);
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const summary = typeof obj.summary === 'string' ? obj.summary.trim().slice(0, 240) : '';
  if (!summary) return null;
  const explanations = Array.isArray(obj.explanations)
    ? obj.explanations
        .filter(x => x && typeof x === 'object' && typeof x.category === 'string' && typeof x.note === 'string' && x.category.trim() && x.note.trim())
        .slice(0, 8)
        .map(x => ({ category: x.category.trim().slice(0, 60), note: x.note.trim().slice(0, 220) }))
    : [];
  if (!explanations.length) return null;
  return { summary, explanations };
}

function shiftYm(ym, offset) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + offset, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function computeCategoryAnomalies({ transactions = [], categories = [], period, minDiffPct = 25, minSharePct = 5 }) {
  if (!/^\d{4}-\d{2}$/.test(String(period || ''))) return [];
  const prevMonths = [-1, -2, -3].map(o => shiftYm(period, o));
  const expCats = categories.filter(c => (c.kind || 'expense') === 'expense');
  const monthTx = transactions.filter(t => t.type === 'expense' && String(t.date || '').startsWith(period));
  const totalMonth = monthTx.reduce((s, t) => s + (Number(t.amount) || 0), 0);
  if (totalMonth <= 0) return [];

  const findings = [];
  for (const c of expCats) {
    const curAmt = monthTx
      .filter(t => t.categoryId === c.id)
      .reduce((s, t) => s + (Number(t.amount) || 0), 0);

    const prevTotals = prevMonths
      .map(m => transactions
        .filter(t => t.type === 'expense' && t.categoryId === c.id && String(t.date || '').startsWith(m))
        .reduce((s, t) => s + (Number(t.amount) || 0), 0))
      .filter(v => v > 0);

    if (!prevTotals.length) continue;
    const avgPrev = Math.round(prevTotals.reduce((a, b) => a + b, 0) / prevTotals.length);
    if (avgPrev <= 0) continue;

    const changePct = Math.round(((curAmt - avgPrev) / avgPrev) * 100);
    const sharePct = Math.round((curAmt / totalMonth) * 100);
    const prevSharePct = Math.round((avgPrev / totalMonth) * 100);
    if (Math.abs(changePct) < minDiffPct) continue;
    if (Math.max(sharePct, prevSharePct) < minSharePct) continue;

    findings.push({
      categoryId: c.id,
      category: c.name,
      icon: c.icon || '📌',
      currentAmount: curAmt,
      avgPrevAmount: avgPrev,
      diffAmount: curAmt - avgPrev,
      monthsCompared: prevTotals.length,
      changePct,
      sharePct,
      direction: changePct >= 0 ? 'naik' : 'turun'
    });
  }

  return findings.sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct)).slice(0, 6);
}

function createRateLimiter({ maxPerMinute = 12, maxPerDay = 80, nowFn = () => Date.now() } = {}) {
  const buckets = new Map();

  function check(ip) {
    const key = String(ip || 'unknown');
    const now = nowFn();
    const dayMs = 86400000;
    const minMs = 60000;

    if (buckets.size > 2000) {
      for (const [k, b] of buckets.entries()) {
        if (now - b.dayStart > dayMs) buckets.delete(k);
      }
    }

    let b = buckets.get(key);
    if (!b) {
      b = { minHits: [], dayStart: now, dayCount: 0 };
      buckets.set(key, b);
    }

    if (now - b.dayStart >= dayMs) {
      b.dayStart = now;
      b.dayCount = 0;
    }
    b.minHits = b.minHits.filter(ts => now - ts < minMs);

    if (b.minHits.length >= maxPerMinute) {
      const oldest = b.minHits[0];
      return { allowed: false, reason: 'minute_limit', retryAfterSec: Math.max(1, Math.ceil((minMs - (now - oldest)) / 1000)) };
    }
    if (b.dayCount >= maxPerDay) {
      return { allowed: false, reason: 'daily_limit', retryAfterSec: Math.max(60, Math.ceil((dayMs - (now - b.dayStart)) / 1000)) };
    }

    b.minHits.push(now);
    b.dayCount += 1;
    return { allowed: true, remainingMinute: maxPerMinute - b.minHits.length, remainingDay: maxPerDay - b.dayCount };
  }

  return { check };
}

function normalizeAiConfig(rawCfg) {
  const cfg = rawCfg && typeof rawCfg === 'object' && !Array.isArray(rawCfg) ? rawCfg : {};
  const consent = cfg.aiConsentAccepted === true;
  let choice = cfg.aiUserChoice === 'disabled' || cfg.aiUserChoice === 'enabled' ? cfg.aiUserChoice : null;
  let enabled;

  if (choice === 'disabled') {
    enabled = false;
  } else if (choice === 'enabled') {
    enabled = true;
  } else if (cfg.aiEnabled === false && consent) {
    // Pengguna lama yang pernah menyetujui lalu memilih nonaktif tetap dipertahankan
    choice = 'disabled';
    enabled = false;
  } else {
    // Pengguna baru atau pengguna lama yang belum pernah mengubah pengaturan mendapat status aktif
    enabled = true;
  }

  return {
    aiEnabled: enabled,
    aiConsentAccepted: consent,
    aiUserChoice: choice
  };
}

module.exports = {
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
};
