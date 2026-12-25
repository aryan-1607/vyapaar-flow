// Phase 5: deterministic change-driver explanation ("why did revenue change?").
const { PERIOD_KEYS } = require('../periods');
const insights = require('../insights');

const explainChange = {
  name: 'explain_change',
  title: 'Change explanation',
  description:
    'Explain WHY a headline metric changed between two periods: revenue, orders or average order value. Decomposes the change into order-volume vs average-order-value effects and ranks the products that drove it most.',
  roles: ['owner', 'admin', 'manager'],
  parameters: {
    type: 'object',
    properties: {
      metric: { type: 'string', enum: ['revenue', 'orders', 'avg_order_value'], default: 'revenue' },
      periodA: { type: 'string', enum: PERIOD_KEYS, default: 'this_month' },
      periodB: { type: 'string', enum: PERIOD_KEYS, default: 'last_month' },
    },
    additionalProperties: false,
  },
  summarize: (args) => `Why did ${String(args.metric || 'revenue').replace(/_/g, ' ')} change`,
  handler: async (ctx, args) => insights.explainChange(ctx, args),
};

module.exports = [explainChange];
