#!/usr/bin/env node
// AI assistant evaluation CLI.
//
//   npm run eval:ai             # deterministic offline planner (heuristic), same tool-call protocol
//   npm run eval:ai:live        # real LLM from .env (AI_PROVIDER / AI_MODEL / API key)
//   npm run eval:ai -- --verbose
//   npm run eval:ai -- --out=evals/reports/run-2026-01.json
//
// Exit code is 1 when any quality threshold fails, so it can gate CI.
// The JSON report is written to evals/reports/latest.json by default.
require('dotenv').config();
const path = require('path');
const { pool } = require('../src/config/db');

function parseArgs(argv) {
  const opts = { planner: 'heuristic', verbose: false, outFile: undefined, goldenFile: undefined, includeAnswers: true };
  for (const arg of argv) {
    if (arg === '--verbose' || arg === '-v') opts.verbose = true;
    else if (arg === '--no-report') opts.outFile = null;
    else if (arg === '--quiet') opts.log = false;
    else if (arg.startsWith('--planner=')) opts.planner = arg.slice('--planner='.length);
    else if (arg.startsWith('--out=')) opts.outFile = path.resolve(process.cwd(), arg.slice('--out='.length));
    else if (arg.startsWith('--golden=')) opts.goldenFile = path.resolve(process.cwd(), arg.slice('--golden='.length));
    else if (arg === '--no-answers') opts.includeAnswers = false;
    else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/evalAi.js [--planner=heuristic|live] [--verbose] [--out=path] [--golden=path] [--no-report] [--no-answers]');
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  return opts;
}

(async () => {
  const opts = parseArgs(process.argv.slice(2));
  const { runEval } = require('../evals/runEval');
  let report;
  try {
    report = await runEval({
      planner: opts.planner,
      outFile: opts.outFile,
      goldenFile: opts.goldenFile,
      verbose: opts.verbose,
      includeAnswers: opts.includeAnswers,
      log: opts.log === undefined ? true : opts.log,
    });
  } catch (err) {
    console.error(`eval failed to run: ${err?.stack || err}`);
    await pool.end().catch(() => {});
    process.exit(2);
  }
  await pool.end().catch(() => {});
  process.exit(report.pass ? 0 : 1);
})();
