const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const env = require('../config/env');
const { query, withTransaction } = require('../config/db');
const { TEST_COMPANIES, TEST_SLUG_PREFIX, TEST_DEFAULT_PASSWORD } = require('../data/testCompanies');

const sha256 = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');

async function seedCompany(company, passwordHash) {
  const existing = await query('SELECT id FROM tenants WHERE slug = $1', [company.slug]);
  if (existing.rowCount) {
    return { slug: company.slug, skipped: true };
  }

  const org = company.organization || {};

  try {
    await withTransaction(async (client) => {
    // 1. Tenant
    const tRes = await client.query(
      `INSERT INTO tenants (
         name, slug, plan, status,
         legal_name, industry, business_size, country, state, city,
         address_line1, address_line2, postal_code, tax_id, website,
         currency, language, timezone, inventory_start_date, fiscal_year,
         valuation_method, inventory_type, inventory_capabilities,
         sku_scale, sales_channels, onboarding_completed,
         ai_queries_limit
       ) VALUES (
         $1,$2,$3,'active',
         $4,$5,$6,$7,$8,$9,
         $10,$11,$12,$13,$14,
         $15,$16,$17,$18,$19,
         $20,$21,$22::jsonb,
         $23,$24::jsonb,true,
         $25
       ) RETURNING id`,
      [
        company.name,
        company.slug,
        company.plan || 'pro',
        org.legalName || null,
        org.industry || null,
        org.businessSize || null,
        org.country || 'India',
        org.state || null,
        org.city || null,
        org.addressLine1 || null,
        org.addressLine2 || null,
        org.postalCode || null,
        org.taxId || null,
        org.website || null,
        org.currency || 'INR',
        org.language || 'English (India)',
        org.timezone || 'Asia/Kolkata',
        org.inventoryStartDate || null,
        org.fiscalYear || 'April - March',
        org.valuationMethod || 'FIFO',
        org.inventoryType || null,
        JSON.stringify(org.inventoryCapabilities || []),
        org.skuScale || null,
        JSON.stringify(org.salesChannels || []),
        company.aiQueriesLimit || 20,
      ]
    );
    const tenantId = tRes.rows[0].id;

    // 2. Users (verified by default so you can explore immediately)
    let ownerId = null;
    for (const u of company.users) {
      const uRes = await client.query(
        `INSERT INTO users (tenant_id, name, email, phone, job_title, password_hash, role, email_verified, is_active, token_version, last_login_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,true,true,1,now())
         RETURNING id`,
        [tenantId, u.name, u.email.toLowerCase(), u.phone || null, u.jobTitle || null, passwordHash, u.role]
      );
      if (u.role === 'owner' && !ownerId) ownerId = uRes.rows[0].id;
    }

    // 3. Pending invite (optional)
    if (company.pendingInvite) {
      const rawToken = crypto.randomBytes(24).toString('hex');
      await client.query(
        `INSERT INTO team_invites (tenant_id, email, name, role, token_hash, invited_by, expires_at)
         VALUES ($1,$2,$3,$4,$5,$6,now() + interval '7 days')`,
        [
          tenantId,
          company.pendingInvite.email.toLowerCase(),
          company.pendingInvite.name || null,
          company.pendingInvite.role || 'staff',
          sha256(rawToken),
          ownerId,
        ]
      );
    }

    // 4. Products + opening stock movements
    const productRows = [];
    for (const p of company.products) {
      const pRes = await client.query(
        `INSERT INTO products (tenant_id, sku, name, description, unit, cost_price, sell_price, tax_pct, reorder_level, on_hand, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         RETURNING id, sku, name, sell_price, tax_pct, on_hand, status`,
        [
          tenantId,
          p.sku,
          p.name,
          p.description || null,
          p.unit || 'pcs',
          p.costPrice || 0,
          p.sellPrice || 0,
          p.taxPct || 0,
          p.reorderLevel || 0,
          p.initialStock || 0,
          p.status || 'active',
        ]
      );
      const row = pRes.rows[0];
      productRows.push(row);
      if ((p.initialStock || 0) > 0) {
        await client.query(
          `INSERT INTO stock_movements (tenant_id, product_id, type, quantity, before_qty, after_qty, ref_type, user_id, note)
           VALUES ($1,$2,'PURCHASE_IN',$3,0,$3,'test_seed',$4,'Opening stock (test seed)')`,
          [tenantId, row.id, p.initialStock, ownerId]
        );
      }
    }

    // 5. Customers
    const customerRows = [];
    for (const c of company.customers) {
      const cRes = await client.query(
        `INSERT INTO customers (tenant_id, name, email, phone, billing_address, shipping_address, tax_id, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         RETURNING id, name, email, phone, billing_address, shipping_address, tax_id`,
        [
          tenantId,
          c.name,
          c.email || null,
          c.phone || null,
          c.billingAddress || null,
          c.shippingAddress || null,
          c.taxId || null,
          c.notes || null,
        ]
      );
      customerRows.push(cRes.rows[0]);
    }

    // 6. Historical Orders (keep last customer with 0 orders to test zero edge case!)
    const activeProducts = productRows.filter((p) => p.status === 'active' && Number(p.on_hand) > 0);
    const orderingCustomers = customerRows.length > 1 ? customerRows.slice(0, -1) : customerRows;
    const days = company.seedHistory?.days || 30;
    const includeAllStatuses = Boolean(company.seedHistory?.includeAllStatuses);
    const includeAnomalies = Boolean(company.seedHistory?.includeAnomalies);
    const statusPool = ['DELIVERED', 'DELIVERED', 'DELIVERED', 'SHIPPED', 'PROCESSING', 'CONFIRMED', 'CANCELLED', 'RETURNED'];

    const now = new Date();
    let seq = 0;

    if (activeProducts.length > 0 && orderingCustomers.length > 0) {
      for (let d = days - 1; d >= 0; d -= 1) {
        const date = new Date(now.getTime() - d * 24 * 60 * 60 * 1000);
        const isWeekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
        const ordersToday = days <= 5 ? (d === 0 ? 1 : 0) : isWeekend ? (d % 2 === 0 ? 1 : 0) : 1 + (d % 2);

        for (let k = 0; k < ordersToday; k += 1) {
          seq += 1;
          const isWalkIn = k === 1 && d % 5 === 0;
          const customer = isWalkIn ? null : orderingCustomers[(d + k) % orderingCustomers.length];
          const p = activeProducts[(d + k * 2) % activeProducts.length];
          const qty = 2 + ((d * 3 + k) % 8);
          const unitPrice = Number(p.sell_price);
          const taxPct = Number(p.tax_pct);
          const subtotal = Number((unitPrice * qty).toFixed(2));
          const discount = d % 7 === 0 ? Number((subtotal * 0.05).toFixed(2)) : 0;
          const tax = Number(((subtotal * taxPct) / 100).toFixed(2));
          const total = Number((subtotal - discount + tax).toFixed(2));
          const status = includeAllStatuses
            ? d < 3
              ? ['CONFIRMED', 'PROCESSING', 'SHIPPED'][d % 3]
              : statusPool[(d + k) % statusPool.length]
            : 'CONFIRMED';

          const year = date.getUTCFullYear();
          const orderNo = `ORD-${year}-${String(seq).padStart(4, '0')}`;

          const ordRes = await client.query(
            `INSERT INTO orders (tenant_id, order_no, customer_id, customer_snapshot, status, subtotal, discount, tax, total, created_by, created_at, updated_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)
             RETURNING id`,
            [
              tenantId,
              orderNo,
              customer ? customer.id : null,
              customer ? JSON.stringify(customer) : null,
              status,
              subtotal,
              discount,
              tax,
              total,
              ownerId,
              date.toISOString(),
            ]
          );
          const oid = ordRes.rows[0].id;

          await client.query(
            `INSERT INTO order_items (tenant_id, order_id, product_id, qty, unit_price, tax_pct, line_total, created_at, updated_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)`,
            [tenantId, oid, p.id, qty, unitPrice, taxPct, subtotal, date.toISOString()]
          );

          await client.query(
            `INSERT INTO order_status_history (tenant_id, order_id, from_status, to_status, user_id, created_at)
             VALUES ($1,$2,NULL,'CONFIRMED',$3,$4)`,
            [tenantId, oid, ownerId, date.toISOString()]
          );
          if (status !== 'CONFIRMED') {
            await client.query(
              `INSERT INTO order_status_history (tenant_id, order_id, from_status, to_status, user_id, created_at)
               VALUES ($1,$2,'CONFIRMED',$3,$4,$5)`,
              [tenantId, oid, status, ownerId, date.toISOString()]
            );
          }
        }
      }

      // 7. Optional anomaly records for AI Insights demo
      if (includeAnomalies && activeProducts.length > 0) {
        seq += 1;
        const bigProd = activeProducts[0];
        const bigCust = orderingCustomers[0];
        const bigDate = new Date(now.getTime() - 4 * 24 * 60 * 60 * 1000);
        const bigQty = 120;
        const bigSub = Number((Number(bigProd.sell_price) * bigQty).toFixed(2));
        const bigTax = Number(((bigSub * Number(bigProd.tax_pct)) / 100).toFixed(2));
        const bigTotal = Number((bigSub + bigTax).toFixed(2));
        const bigOrdNo = `ORD-${bigDate.getUTCFullYear()}-${String(seq).padStart(4, '0')}`;

        const bigOrd = await client.query(
          `INSERT INTO orders (tenant_id, order_no, customer_id, customer_snapshot, status, subtotal, discount, tax, total, created_by, created_at, updated_at)
           VALUES ($1,$2,$3,$4,'DELIVERED',$5,0,$6,$7,$8,$9,$9)
           RETURNING id`,
          [tenantId, bigOrdNo, bigCust.id, JSON.stringify(bigCust), bigSub, bigTax, bigTotal, ownerId, bigDate.toISOString()]
        );
        await client.query(
          `INSERT INTO order_items (tenant_id, order_id, product_id, qty, unit_price, tax_pct, line_total, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)`,
          [tenantId, bigOrd.rows[0].id, bigProd.id, bigQty, bigProd.sell_price, bigProd.tax_pct, bigSub, bigDate.toISOString()]
        );
        await client.query(
          `INSERT INTO stock_movements (tenant_id, product_id, type, quantity, before_qty, after_qty, ref_type, user_id, note, created_at)
           VALUES ($1,$2,'DAMAGE',-15,95,80,'adjustment',$3,'Water damage in monsoon storage (test anomaly)',$4)`,
          [tenantId, bigProd.id, ownerId, bigDate.toISOString()]
        );
      }
    }

    await client.query(
      'UPDATE tenants SET order_seq = $2, order_seq_year = $3 WHERE id = $1',
      [tenantId, seq, now.getUTCFullYear()]
    );
    });
  } catch (err) {
    if (err.code === '23505') {
      return { slug: company.slug, skipped: true };
    }
    throw err;
  }

  return { slug: company.slug, seeded: true };
}

async function ensureTestCompaniesSeeded() {
  if (!env.testMode || env.nodeEnv === 'production') {
    return { enabled: false, results: [] };
  }
  const passwordHash = await bcrypt.hash(TEST_DEFAULT_PASSWORD, env.bcryptRounds);
  const results = [];
  for (const company of TEST_COMPANIES) {
    results.push(await seedCompany(company, passwordHash));
  }
  return { enabled: true, results };
}

async function clearTestCompanies() {
  const res = await query('DELETE FROM tenants WHERE slug LIKE $1 RETURNING slug', [
    `${TEST_SLUG_PREFIX}%`,
  ]);
  return { deleted: res.rowCount, slugs: res.rows.map((r) => r.slug) };
}

function getTestAccountDirectory() {
  if (!env.testMode || env.nodeEnv === 'production') {
    return null;
  }
  return {
    password: TEST_DEFAULT_PASSWORD,
    companies: TEST_COMPANIES.map((c) => ({
      name: c.name,
      slug: c.slug,
      currency: c.organization.currency,
      timezone: c.organization.timezone,
      users: c.users.map((u) => ({
        name: u.name,
        email: u.email,
        role: u.role,
        jobTitle: u.jobTitle,
      })),
    })),
  };
}

module.exports = {
  ensureTestCompaniesSeeded,
  clearTestCompanies,
  getTestAccountDirectory,
  TEST_SLUG_PREFIX,
};
