const express = require('express');
const path = require('path');
const ai = require('./ai');
const {
  validateCategorizeInput,
  validateSummaryInput,
  validateAnomalyInput,
  createRateLimiter
} = require('./lib/ai-logic');

function createApp({
  aiService = ai,
  rateLimiter = createRateLimiter({ maxPerMinute: 12, maxPerDay: 80 })
} = {}) {
  const app = express();
  app.set('trust proxy', 1);

  app.use('/api/ai', express.json({ limit: '16kb' }));
  app.use((err, req, res, next) => {
    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Permintaan terlalu besar.' });
    }
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return res.status(400).json({ error: 'Format JSON tidak valid.' });
    }
    next(err);
  });

  function guardAiRequest(req, res, next) {
    if (req.headers['x-ai-consent'] !== '1') {
      return res.status(403).json({
        code: 'consent_required',
        error: 'Aktifkan fitur AI di Pengaturan terlebih dahulu.'
      });
    }
    const rl = rateLimiter.check(req.ip);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      return res.status(429).json({
        code: 'rate_limited',
        error: 'Saran AI sedang tidak tersedia, coba lagi nanti.'
      });
    }
    next();
  }

  app.get('/api/ai/status', (req, res) => {
    const available = aiService.isConfigured();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      available,
      reason: available ? 'ok' : 'not_configured',
      freeTierNotice: true,
      features: {
        categorize: available,
        summary: available,
        anomaly: available
      }
    });
  });

  app.post('/api/ai/categorize', guardAiRequest, async (req, res) => {
    const check = validateCategorizeInput(req.body);
    if (!check.ok) {
      return res.status(check.status || 400).json({ error: check.error });
    }
    const result = await aiService.categorizeExpense(check.value);
    if (!result.ok) {
      return res.status(result.status || 503).json({ code: result.code, error: result.message });
    }
    res.json(result.data);
  });

  app.post('/api/ai/summary', guardAiRequest, async (req, res) => {
    const check = validateSummaryInput(req.body);
    if (!check.ok) {
      return res.status(check.status || 400).json({ error: check.error });
    }
    const result = await aiService.summarizeMonth(check.value);
    if (!result.ok) {
      return res.status(result.status || 503).json({ code: result.code, error: result.message });
    }
    res.json(result.data);
  });

  app.post('/api/ai/anomaly', guardAiRequest, async (req, res) => {
    const check = validateAnomalyInput(req.body);
    if (!check.ok) {
      return res.status(check.status || 400).json({ error: check.error });
    }
    const result = await aiService.explainAnomalies(check.value);
    if (!result.ok) {
      return res.status(result.status || 503).json({ code: result.code, error: result.message });
    }
    res.json(result.data);
  });

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Endpoint tidak ditemukan.' });
  });

  app.use(express.static(__dirname, {
    setHeaders(res, filePath) {
      if (filePath.endsWith('sw.js') || filePath.endsWith('.js') || filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    }
  }));

  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
  });

  return app;
}

const app = createApp();

if (require.main === module) {
  const PORT = 3000;
  const HOST = '0.0.0.0';
  app.listen(PORT, HOST, () => {
    console.log(`Server running at http://${HOST}:${PORT}`);
  });
}

module.exports = { app, createApp };
