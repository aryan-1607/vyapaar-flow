const { pool } = require('../src/config/db');
const { ensureTestCompaniesSeeded, clearTestCompanies } = require('../src/utils/testSeedLoader');

const mode = process.argv[2];

(async () => {
  if (mode === 'clear') {
    const res = await clearTestCompanies();
    console.log(`Cleared ${res.deleted} test compan${res.deleted === 1 ? 'y' : 'ies'}.`);
  } else {
    const res = await ensureTestCompaniesSeeded();
    if (!res.enabled) {
      console.log('TEST=true is not enabled (or NODE_ENV=production). Skipping test company seed.');
    } else {
      console.log('Test companies ready:', res.results);
    }
  }
  await pool.end();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
