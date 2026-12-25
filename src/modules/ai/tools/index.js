// Registers the full read-only AI tool catalog once per process.
const registry = require('./registry');
const analyticsTools = require('./analytics');
const inventoryTools = require('./inventory');
const knowledgeTools = require('./knowledge');
const insightTools = require('./insights');

let registered = false;

function registerAll() {
  if (registered) return;
  for (const tool of [...analyticsTools, ...inventoryTools, ...knowledgeTools, ...insightTools]) {
    registry.register(tool);
  }
  registered = true;
}

registerAll();

module.exports = registry;
