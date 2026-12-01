const { GoogleGenAI, Type, ThinkingLevel } = require('@google/genai');
const {
  validateCategorizeResponse,
  validateSummaryResponse,
  validateAnomalyResponse
} = require('./lib/ai-logic');

const AI_CONFIG = {
  categorize: {
    model: 'gemini-3.1-flash-lite',
    timeoutMs: 5000,
    maxOutputTokens: 250
  },
  summary: {
    model: 'gemini-4-hydrogen',
    timeoutMs: 15000,
    maxOutputTokens: 1000,
    thinkingLevel: ThinkingLevel.LOW
  },
  anomaly: {
    model: 'gemini-4-hydrogen',
    timeoutMs: 25000,
    maxOutputTokens: 1200,
    thinkingLevel: ThinkingLevel.LOW
  }
};

function getApiKey() {
  return String(process.env.GEMINI_API_KEY || '').trim();
}

function isConfigured() {
  return getApiKey().length > 0;
}

let cachedClient = null;
let cachedKey = '';
function getClient() {
  const key = getApiKey();
  if (!key) return null;
  if (!cachedClient || cachedKey !== key) {
    cachedKey = key;
    cachedClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });
  }
  return cachedClient;
}

function classifyError(err) {
  const status = err && (err.status || err.code || err.httpStatusCode);
  const msg = String((err && err.message) || '');
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)) {
    return {
      status: 429,
      code: 'quota_exceeded',
      message: 'Saran AI sedang tidak tersedia, coba lagi nanti.'
    };
  }
  if (status === 403 || status === 400 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
    return {
      status: 503,
      code: 'auth_error',
      message: 'Saran AI sedang tidak tersedia, coba lagi nanti.'
    };
  }
  if (err && err.code === 'ETIMEDOUT') {
    return {
      status: 504,
      code: 'timeout',
      message: 'Saran tidak tersedia saat ini. Anda tetap bisa memilih kategori sendiri.'
    };
  }
  return {
    status: 503,
    code: 'unavailable',
    message: 'Saran tidak tersedia saat ini. Anda tetap bisa memilih kategori sendiri.'
  };
}

function withTimeout(promise, timeoutMs) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const e = new Error('AI request timed out');
      e.code = 'ETIMEDOUT';
      reject(e);
    }, timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function callWithRetry(fn, timeoutMs) {
  try {
    return await withTimeout(fn(), timeoutMs);
  } catch (err) {
    const info = classifyError(err);
    // Hanya coba ulang 1x untuk error jaringan/server sementara, jangan retry kuota habis / auth
    if (info.code === 'unavailable') {
      await new Promise(r => setTimeout(r, 400));
      return await withTimeout(fn(), timeoutMs);
    }
    throw err;
  }
}

async function categorizeExpense({ description, categories }) {
  const client = getClient();
  if (!client) {
    return {
      ok: false,
      status: 503,
      code: 'not_configured',
      message: 'Saran tidak tersedia saat ini. Anda tetap bisa memilih kategori sendiri.'
    };
  }

  const cfg = AI_CONFIG.categorize;
  const catList = categories.map(c => `- ${c.id}: ${c.name}`).join('\n');
  const prompt = `Deskripsi pengeluaran: "${description}"\n\nDaftar kategori yang tersedia:\n${catList}\n\nPilih satu kategori yang paling cocok.`;

  const t0 = Date.now();
  try {
    const response = await callWithRetry(() => client.models.generateContent({
      model: cfg.model,
      contents: prompt,
      config: {
        systemInstruction: 'Kamu asisten pengelompokan pengeluaran pribadi berbahasa Indonesia. Pilih tepat satu kategori dari daftar yang diberikan. Kembalikan JSON singkat saja (alasan maksimal 12 kata).',
        responseMimeType: 'application/json',
        maxOutputTokens: cfg.maxOutputTokens,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            categoryId: { type: Type.STRING, description: 'ID kategori persis seperti di daftar.' },
            categoryName: { type: Type.STRING, description: 'Nama kategori persis seperti di daftar.' },
            confidence: { type: Type.STRING, description: 'tinggi, sedang, atau rendah.' },
            reason: { type: Type.STRING, description: 'Alasan singkat dalam bahasa Indonesia (maks 12 kata).' }
          },
          required: ['categoryId', 'categoryName', 'confidence', 'reason']
        }
      }
    }), cfg.timeoutMs);

    const parsed = validateCategorizeResponse(response.text, categories);
    const ms = Date.now() - t0;
    if (!parsed) {
      console.warn(`[AI] feature=categorize status=invalid_schema ms=${ms}`);
      return {
        ok: false,
        status: 502,
        code: 'invalid_response',
        message: 'Saran tidak tersedia saat ini. Anda tetap bisa memilih kategori sendiri.'
      };
    }
    console.info(`[AI] feature=categorize status=ok ms=${ms}`);
    return { ok: true, data: parsed, ms };
  } catch (err) {
    const info = classifyError(err);
    console.warn(`[AI] feature=categorize status=${info.code} ms=${Date.now() - t0}`);
    return { ok: false, ...info };
  }
}

async function summarizeMonth({ period, categories, trend }) {
  const client = getClient();
  if (!client) {
    return {
      ok: false,
      status: 503,
      code: 'not_configured',
      message: 'Saran AI sedang tidak tersedia, coba lagi nanti.'
    };
  }

  const cfg = AI_CONFIG.summary;
  const lines = categories.map(c => {
    const parts = [`${c.name}: porsi ${c.sharePct}%`];
    if (c.vsPrevPct !== null) parts.push(`vs bulan lalu ${c.vsPrevPct >= 0 ? '+' : ''}${c.vsPrevPct}%`);
    if (c.vsBudgetPct !== null) parts.push(`terpakai ${c.vsBudgetPct}% dari anggaran`);
    return `- ${parts.join(', ')}`;
  }).join('\n');

  const prompt = `Periode: ${period}\nPerubahan total pengeluaran vs bulan lalu: ${trend.expenseChangePct == null ? 'belum ada pembanding' : (trend.expenseChangePct >= 0 ? '+' : '') + trend.expenseChangePct + '%'}\nKategori melewati anggaran: ${trend.overBudgetCategories.length ? trend.overBudgetCategories.join(', ') : 'tidak ada'}\n\nKomposisi kategori (persentase saja):\n${lines}`;

  const t0 = Date.now();
  try {
    const response = await callWithRetry(() => client.models.generateContent({
      model: cfg.model,
      contents: prompt,
      config: {
        systemInstruction: 'Kamu membantu pengguna memahami pola pengeluarannya dalam bahasa Indonesia sehari-hari yang ramah, singkat, dan tidak menghakimi. Jangan mengarang angka atau nominal Rupiah baru; gunakan hanya persentase dan nama kategori dari data yang diberikan. Buat 1 headline singkat (maks 18 kata), 2-3 poin sorotan singkat, dan 1 saran praktis singkat.',
        responseMimeType: 'application/json',
        maxOutputTokens: cfg.maxOutputTokens,
        thinkingConfig: { thinkingLevel: cfg.thinkingLevel },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING, description: 'Ringkasan utama 1 kalimat.' },
            highlights: { type: Type.ARRAY, items: { type: Type.STRING }, description: '2-3 poin utama pola kategori.' },
            tip: { type: Type.STRING, description: '1 saran praktis singkat.' }
          },
          required: ['headline', 'highlights', 'tip']
        }
      }
    }), cfg.timeoutMs);

    const parsed = validateSummaryResponse(response.text);
    const ms = Date.now() - t0;
    if (!parsed) {
      console.warn(`[AI] feature=summary status=invalid_schema ms=${ms}`);
      return {
        ok: false,
        status: 502,
        code: 'invalid_response',
        message: 'Ringkasan AI sedang tidak tersedia, coba lagi nanti.'
      };
    }
    console.info(`[AI] feature=summary status=ok ms=${ms}`);
    return { ok: true, data: parsed, ms };
  } catch (err) {
    const info = classifyError(err);
    console.warn(`[AI] feature=summary status=${info.code} ms=${Date.now() - t0}`);
    return { ok: false, status: info.status, code: info.code, message: 'Saran AI sedang tidak tersedia, coba lagi nanti.' };
  }
}

async function explainAnomalies({ period, findings }) {
  const client = getClient();
  if (!client) {
    return {
      ok: false,
      status: 503,
      code: 'not_configured',
      message: 'Saran AI sedang tidak tersedia, coba lagi nanti.'
    };
  }

  const cfg = AI_CONFIG.anomaly;
  const lines = findings.map(f =>
    `- ${f.category}: ${f.direction} ${Math.abs(f.changePct)}% dibanding rata-rata bulan sebelumnya (porsi ${f.sharePct}% bulan ini)`
  ).join('\n');
  const prompt = `Periode: ${period}\nTemuan perubahan pengeluaran yang sudah dihitung aplikasi:\n${lines}`;

  const t0 = Date.now();
  try {
    const response = await callWithRetry(() => client.models.generateContent({
      model: cfg.model,
      contents: prompt,
      config: {
        systemInstruction: 'Kamu menjelaskan temuan perubahan pengeluaran dalam bahasa Indonesia yang jelas, netral, dan membantu. Gunakan hanya temuan dan angka persentase yang diberikan; jangan menghitung ulang atau mengarang nominal uang. Berikan 1 ringkasan singkat (maks 20 kata) dan penjelasan singkat per kategori.',
        responseMimeType: 'application/json',
        maxOutputTokens: cfg.maxOutputTokens,
        thinkingConfig: { thinkingLevel: cfg.thinkingLevel },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING, description: 'Ringkasan 1 kalimat dari semua temuan.' },
            explanations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  category: { type: Type.STRING },
                  note: { type: Type.STRING, description: 'Penjelasan dan langkah cek singkat (maks 25 kata).' }
                },
                required: ['category', 'note']
              }
            }
          },
          required: ['summary', 'explanations']
        }
      }
    }), cfg.timeoutMs);

    const parsed = validateAnomalyResponse(response.text);
    const ms = Date.now() - t0;
    if (!parsed) {
      console.warn(`[AI] feature=anomaly status=invalid_schema ms=${ms}`);
      return {
        ok: false,
        status: 502,
        code: 'invalid_response',
        message: 'Penjelasan AI sedang tidak tersedia, coba lagi nanti.'
      };
    }
    console.info(`[AI] feature=anomaly status=ok ms=${ms}`);
    return { ok: true, data: parsed, ms };
  } catch (err) {
    const info = classifyError(err);
    console.warn(`[AI] feature=anomaly status=${info.code} ms=${Date.now() - t0}`);
    return { ok: false, status: info.status, code: info.code, message: 'Saran AI sedang tidak tersedia, coba lagi nanti.' };
  }
}

module.exports = {
  AI_CONFIG,
  isConfigured,
  categorizeExpense,
  summarizeMonth,
  explainAnomalies
};
