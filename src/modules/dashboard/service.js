const { query } = require('../../config/db');
const { isValidTimezone } = require('../../utils/constants');

// F13: Dashboard summary computes all day/week/month boundaries in the tenant's configured timezone.
// Weeks start on Monday (PostgreSQL date_trunc('week', ...)).
exports.summary = async (tenantId) => {
  const tzRes = await query('SELECT timezone, currency FROM tenants WHERE id = $1', [tenantId]);
  const rawTz = tzRes.rows[0]?.timezone || 'Asia/Kolkata';
  const tz = isValidTimezone(rawTz) ? rawTz : 'UTC';
  const currency = tzRes.rows[0]?.currency || 'INR';

  const [orderKpisRes, productKpisRes, salesTrendRes, topProductsRes, ordersByStatusRes, recentOrdersRes, lowStockRes] =
    await Promise.all([
      query(
        `SELECT
           COALESCE(sum(total) FILTER (WHERE status NOT IN ('CANCELLED','RETURNED') AND (created_at AT TIME ZONE $2) >= date_trunc('day', now() AT TIME ZONE $2)), 0) AS sales_today,
           COALESCE(sum(total) FILTER (WHERE status NOT IN ('CANCELLED','RETURNED') AND (created_at AT TIME ZONE $2) >= date_trunc('week', now() AT TIME ZONE $2)), 0) AS sales_week,
           COALESCE(sum(total) FILTER (WHERE status NOT IN ('CANCELLED','RETURNED') AND (created_at AT TIME ZONE $2) >= date_trunc('month', now() AT TIME ZONE $2)), 0) AS sales_month,
           count(*) FILTER (WHERE status NOT IN ('CANCELLED','RETURNED') AND (created_at AT TIME ZONE $2) >= date_trunc('month', now() AT TIME ZONE $2))::int AS orders_month,
           count(*) FILTER (WHERE status IN ('CONFIRMED','PROCESSING'))::int AS pending_orders
         FROM orders
        WHERE tenant_id = $1`,
        [tenantId, tz]
      ),
      query(
        `SELECT
           count(*) FILTER (WHERE on_hand <= reorder_level)::int AS low_stock_count,
           COALESCE(sum(on_hand * cost_price), 0) AS stock_value
         FROM products
        WHERE tenant_id = $1 AND status = 'active'`,
        [tenantId]
      ),
      query(
        `WITH days AS (
           SELECT generate_series(
             date_trunc('day', now() AT TIME ZONE $2) - interval '29 days',
             date_trunc('day', now() AT TIME ZONE $2),
             interval '1 day'
           ) AS day_start
         )
         SELECT to_char(d.day_start, 'YYYY-MM-DD') AS day,
                COALESCE(sum(o.total), 0) AS sales,
                count(o.id)::int AS orders
           FROM days d
           LEFT JOIN orders o
             ON o.tenant_id = $1
            AND o.status NOT IN ('CANCELLED', 'RETURNED')
            AND (o.created_at AT TIME ZONE $2) >= d.day_start
            AND (o.created_at AT TIME ZONE $2) < d.day_start + interval '1 day'
          GROUP BY d.day_start
          ORDER BY d.day_start`,
        [tenantId, tz]
      ),
      query(
        `SELECT p.id, p.name, p.sku,
                sum(oi.qty)::int AS units,
                COALESCE(sum(oi.line_total), 0) AS revenue
           FROM order_items oi
           JOIN orders o ON o.id = oi.order_id AND o.tenant_id = oi.tenant_id
           JOIN products p ON p.id = oi.product_id AND p.tenant_id = oi.tenant_id
          WHERE o.tenant_id = $1
            AND o.status NOT IN ('CANCELLED', 'RETURNED')
            AND (o.created_at AT TIME ZONE $2) >= date_trunc('day', now() AT TIME ZONE $2) - interval '29 days'
          GROUP BY p.id, p.name, p.sku
          ORDER BY units DESC, revenue DESC
          LIMIT 5`,
        [tenantId, tz]
      ),
      query(
        `SELECT status, count(*)::int AS count
           FROM orders
          WHERE tenant_id = $1
          GROUP BY status
          ORDER BY status`,
        [tenantId]
      ),
      query(
        `SELECT o.id, o.order_no, o.status, o.total, o.created_at, c.name AS customer_name
           FROM orders o
           LEFT JOIN customers c ON c.id = o.customer_id AND c.tenant_id = o.tenant_id
          WHERE o.tenant_id = $1
          ORDER BY o.created_at DESC, o.id
          LIMIT 6`,
        [tenantId]
      ),
      query(
        `SELECT id, name, sku, unit, on_hand, reorder_level
           FROM products
          WHERE tenant_id = $1 AND status = 'active' AND on_hand <= reorder_level
          ORDER BY on_hand ASC, name ASC
          LIMIT 6`,
        [tenantId]
      ),
    ]);

  return {
    timezone: tz,
    currency,
    weekStartsOn: 'Monday',
    kpis: {
      ...orderKpisRes.rows[0],
      ...productKpisRes.rows[0],
    },
    salesTrend: salesTrendRes.rows,
    topProducts: topProductsRes.rows,
    ordersByStatus: ordersByStatusRes.rows,
    recentOrders: recentOrdersRes.rows,
    lowStockItems: lowStockRes.rows,
  };
};
