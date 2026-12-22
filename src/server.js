const env = require('./config/env');
const app = require('./app');
const { ensureTestCompaniesSeeded } = require('./utils/testSeedLoader');

async function start() {
  if (env.testMode) {
    try {
      const res = await ensureTestCompaniesSeeded();
      const seeded = res.results.filter((r) => r.seeded).length;
      if (seeded > 0) {
        console.log(`[TEST=true] Seeded ${seeded} demo compan${seeded === 1 ? 'y' : 'ies'} from src/data/testCompanies.js`);
      } else {
        console.log('[TEST=true] Demo test companies are ready.');
      }
    } catch (err) {
      console.error('[TEST=true] Failed to seed demo companies:', err.message);
    }
  }

  app.listen(env.port, () => console.log(`API running on http://localhost:${env.port}`));
}

start();
app.get("/api/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "Server is healthy"
    });
});

