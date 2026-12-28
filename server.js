const express = require('express');
const path = require('path');

function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  const publicDir = path.join(__dirname, 'www');

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Endpoint tidak ditemukan.' });
  });

  app.use(express.static(publicDir, {
    setHeaders(res, filePath) {
      if (filePath.endsWith('sw.js') || filePath.endsWith('.js') || filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    }
  }));

  app.get(/\.(js|css|png|jpg|jpeg|webp|svg|ico|json|webmanifest|map)$/i, (req, res) => {
    res.status(404).send('Not found');
  });

  app.get('*', (req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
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
