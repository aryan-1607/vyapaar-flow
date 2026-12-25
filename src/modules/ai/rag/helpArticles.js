// Built-in VyaparFlow help articles (global knowledge, indexed with tenant_id NULL).
const HELP_ARTICLES = [
  {
    slug: 'create-order',
    title: 'How to create an order',
    body: 'Open Orders → New order, choose a customer (or leave Walk-in), add products with quantities and apply an optional discount. Saving the order deducts stock from inventory and assigns the next ORD-YYYY-NNNN number.',
  },
  {
    slug: 'order-statuses',
    title: 'Order statuses explained',
    body: 'Orders move through DRAFT, CONFIRMED, PROCESSING, SHIPPED, DELIVERED. CANCELLED and RETURNED orders are excluded from sales, top products, profit and receivables reports. Cancelling or returning an order restores stock.',
  },
  {
    slug: 'payment-statuses',
    title: 'Payment statuses and receivables',
    body: 'Orders can be UNPAID, PARTIAL, PAID or REFUNDED. Receivables include UNPAID and PARTIAL orders that are not cancelled or returned. VyaparFlow does not store partial payment amounts, so PARTIAL orders are counted at full order total.',
  },
  {
    slug: 'low-stock',
    title: 'Low stock and reorder level',
    body: 'A product is low on stock when it is active and its on-hand quantity is less than or equal to its reorder level. Products with zero stock are out of stock. Set reorder level per product under Products → Edit.',
  },
  {
    slug: 'adjust-stock',
    title: 'How to adjust stock',
    body: 'Open Inventory → Adjust stock, pick a product and enter the change quantity with a reason. Positive adjustments are PURCHASE_IN or RETURN_IN; negative adjustments are ADJUSTMENT, DAMAGE or SALE_OUT. Every change is recorded in the stock ledger.',
  },
  {
    slug: 'reorder-suggestions',
    title: 'How reorder suggestions work',
    body: 'Reorder suggestions use the last 30 days of sales velocity to estimate 14-day demand plus safety stock (maximum of reorder level and 7 days of average demand), then subtract current on-hand stock. Urgency is High when stock is zero or lasts 5 days or less, Medium when at/below reorder level or 14 days or less.',
  },
  {
    slug: 'forecast-model',
    title: 'Demand forecast model',
    body: 'Demand forecasts compare several statistical candidates over up to 120 days of sales history: damped ETS with weekday seasonality, Holt damped trend, Croston-SBA for intermittent demand, seasonal naive and moving average. A holdout backtest picks the model with the lowest WAPE and reports MAE, MAPE, sMAPE, MASE and interval coverage. Forecasts include 80% and 95% prediction intervals from holdout residuals that widen with the horizon, and reorder suggestions use statistical safety stock (service level z-score x demand sigma x square root of lead time). Products with fewer than 5 active sales days are marked as cold start (simple moving average) and use the reorder level as a buffer.',
  },
  {
    slug: 'returns',
    title: 'How to handle returns and cancellations',
    body: 'Change an order status to RETURNED or CANCELLED from the order page. Owned stock is added back to inventory and the order is excluded from sales, profit and top-product analytics.',
  },
  {
    slug: 'inventory-valuation',
    title: 'Inventory valuation',
    body: 'Stock value at cost is on-hand quantity multiplied by the product cost price. Retail value uses the selling price. Archived products are excluded from inventory valuation and stock status.',
  },
  {
    slug: 'roles',
    title: 'Team roles and AI access',
    body: 'Owners, admins and managers can use the AI assistant and AI insights. Owners can manage team roles, billing and workspace settings. Cost and profit tools are restricted to managers and above.',
  },
  {
    slug: 'invite-team',
    title: 'How to invite team members',
    body: 'Open Team → Invite member, enter their email and role. They receive a secure invite link to set their own password. You can revoke or resend an invite at any time.',
  },
  {
    slug: 'taxes-discounts',
    title: 'Tax and discounts on orders',
    body: 'Line totals are quantity × selling price (pre-tax). Tax is calculated per product tax percentage. Order total = subtotal − discount + tax. Profit summaries use pre-tax item revenue minus order discounts.',
  },
  {
    slug: 'ai-assistant',
    title: 'What the AI assistant can do',
    body: 'The AI assistant is read-only. It can summarise sales, compare periods, list top products and customers, check stock, low stock, dead stock and movements, value inventory, find orders, show receivables and profit, forecast demand and suggest reorders. It never modifies records and only reads your own workspace data.',
  },
  {
    slug: 'ai-data-privacy',
    title: 'AI data privacy',
    body: 'Only the question text and compact tool results needed to answer it (aggregated numbers, product and customer names relevant to the question) are sent to the configured AI provider. Tenant isolation is enforced on the server from your login session.',
  },
];

module.exports = { HELP_ARTICLES };
