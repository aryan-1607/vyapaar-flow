// Test-only seed dataset for 3 complete companies.
// Loaded ONLY when TEST=true in backend/.env (and NODE_ENV !== 'production').
// All demo tenants use the reserved slug prefix "vf-test-" so real tenants are never touched.

const TEST_SLUG_PREFIX = 'vf-test-';
const TEST_DEFAULT_PASSWORD = process.env.TEST_DEMO_PASSWORD || 'Demo@1234';

const TEST_COMPANIES = [
  {
    slug: 'vf-test-sharma-distributors',
    name: 'Sharma Distributors Pvt. Ltd.',
    plan: 'pro',
    organization: {
      legalName: 'Sharma Distributors Private Limited',
      industry: 'Wholesale & Distribution',
      businessSize: 'Medium (21–100)',
      country: 'India',
      state: 'Maharashtra',
      city: 'Mumbai',
      addressLine1: '402 Trade Centre, Bandra Kurla Complex',
      addressLine2: 'Bandra East',
      postalCode: '400051',
      taxId: '27AABCS1429B1ZB',
      website: 'https://sharmadist.demo.com',
      currency: 'INR',
      language: 'English (India)',
      timezone: 'Asia/Kolkata',
      inventoryStartDate: '2026-01-01',
      fiscalYear: 'April - March',
      valuationMethod: 'FIFO',
      inventoryType: 'Wholesale & B2B distribution',
      inventoryCapabilities: ['Low-stock automated alerts', 'GST / Tax-ready invoicing', 'Immutable stock ledger'],
      skuScale: '100 – 1,000 SKUs',
      salesChannels: ['B2B Wholesale', 'Walk-in / Counter'],
    },
    aiQueriesLimit: 100,
    users: [
      { name: 'Rajesh Sharma', email: 'owner@sharmadist.demo.com', role: 'owner', jobTitle: 'Managing Director', phone: '+91 98200 10001' },
      { name: 'Neha Kulkarni', email: 'admin@sharmadist.demo.com', role: 'admin', jobTitle: 'Operations Head', phone: '+91 98200 10002' },
      { name: 'Vikram Joshi', email: 'manager@sharmadist.demo.com', role: 'manager', jobTitle: 'Warehouse Manager', phone: '+91 98200 10003' },
      { name: 'Pooja Nair', email: 'staff@sharmadist.demo.com', role: 'staff', jobTitle: 'Sales Executive', phone: '+91 98200 10004' },
      { name: 'Karan Mehta', email: 'viewer@sharmadist.demo.com', role: 'viewer', jobTitle: 'Accountant (Read-only)', phone: '+91 98200 10005' },
    ],
    products: [
      { sku: 'SD-PEN-01', name: 'Gel Pen Black (Box of 20)', description: 'Smooth 0.5mm waterproof gel pens.', unit: 'box', costPrice: 90, sellPrice: 165, taxPct: 12, reorderLevel: 30, initialStock: 260 },
      { sku: 'SD-PEN-02', name: 'Ball Pen Blue (Box of 50)', description: 'Bulk office ball pens.', unit: 'box', costPrice: 110, sellPrice: 195, taxPct: 12, reorderLevel: 25, initialStock: 18 }, // low stock
      { sku: 'SD-NB-A4', name: 'A4 Spiral Notebook 200pg', description: 'Hardbound ruled notebook.', unit: 'pcs', costPrice: 48, sellPrice: 99, taxPct: 12, reorderLevel: 40, initialStock: 310 },
      { sku: 'SD-COPY-500', name: 'A4 Copier Paper 75 GSM (500 Sheets)', description: 'Laser & inkjet friendly ream.', unit: 'box', costPrice: 185, sellPrice: 279, taxPct: 18, reorderLevel: 20, initialStock: 145 },
      { sku: 'SD-MKR-04', name: 'Whiteboard Marker Set (4 Colors)', description: 'Low-odor chisel tip markers.', unit: 'box', costPrice: 60, sellPrice: 125, taxPct: 18, reorderLevel: 15, initialStock: 82 },
      { sku: 'SD-CALC-12', name: 'Desktop Calculator 12-Digit', description: 'Dual solar/battery business calculator.', unit: 'pcs', costPrice: 210, sellPrice: 420, taxPct: 18, reorderLevel: 10, initialStock: 0 }, // out of stock (zero edge case!)
      { sku: 'SD-STAP-10', name: 'Heavy Duty Stapler No. 10', description: 'Steel body stapler with 1000 pins.', unit: 'pcs', costPrice: 75, sellPrice: 149, taxPct: 18, reorderLevel: 20, initialStock: 12 }, // low stock
      { sku: 'SD-FILE-20', name: 'Lever Arch Ring Binder File', description: 'A4 matte polypropylene binder.', unit: 'pcs', costPrice: 65, sellPrice: 130, taxPct: 12, reorderLevel: 25, initialStock: 140 },
      { sku: 'SD-TAPE-48', name: 'Packing Tape Transparent 48mm', description: 'Industrial carton sealing roll.', unit: 'pcs', costPrice: 28, sellPrice: 55, taxPct: 18, reorderLevel: 50, initialStock: 210 },
      { sku: 'SD-OLD-99', name: 'Discontinued Fax Paper Roll', description: 'Legacy thermal roll (archived).', unit: 'pcs', costPrice: 40, sellPrice: 80, taxPct: 12, reorderLevel: 0, initialStock: 0, status: 'archived' },
    ],
    customers: [
      { name: 'Reliance Office Mart', email: 'orders@relianceoffice.demo.com', phone: '+91 98111 22233', billingAddress: '12 Nariman Point, Mumbai 400021', shippingAddress: 'Warehouse 7, Bhiwandi, Thane 421302', taxId: '27AADCR1234F1Z5', notes: 'Preferred B2B account, monthly bulk orders.' },
      { name: 'Patel Stationery House', email: 'buy@patelstationery.demo.com', phone: '+91 98222 33344', billingAddress: '45 CG Road, Ahmedabad 380009', shippingAddress: '45 CG Road, Ahmedabad 380009', taxId: '24AABCP5678G1Z9', notes: 'Fast payment via UPI.' },
      { name: 'Metro Corporate Supplies', email: 'procurement@metrosupplies.demo.com', phone: '+91 98333 44455', billingAddress: '88 MG Road, Bengaluru 560001', shippingAddress: 'Plot 14, Peenya Industrial Area, Bengaluru 560058', taxId: '29AACCM9012H1Z1' },
      { name: 'Gupta Book Depot', email: 'gupta.books@test.demo.com', phone: '+91 98444 55566', billingAddress: '21 Connaught Place, New Delhi 110001', shippingAddress: '21 Connaught Place, New Delhi 110001', taxId: '07AAACG3456K1Z3' },
      { name: 'Zero Order Prospect', email: 'prospect@test.demo.com', phone: '+91 98555 66677', billingAddress: '7 Park Street, Kolkata 700016', notes: 'New lead with 0 orders yet (edge case check).' },
    ],
    pendingInvite: {
      email: 'new.staff@sharmadist.demo.com',
      name: 'Rohan Verma',
      role: 'staff',
    },
    seedHistory: { days: 180, includeAnomalies: true, includeAllStatuses: true },
  },

  {
    slug: 'vf-test-novatech-electronics',
    name: 'NovaTech Electronics Inc.',
    plan: 'enterprise',
    organization: {
      legalName: 'NovaTech Electronics LLC',
      industry: 'Electronics & Hardware',
      businessSize: 'Medium (21–100)',
      country: 'United States',
      state: 'New York',
      city: 'New York',
      addressLine1: '350 Fifth Avenue, Suite 4200',
      postalCode: '10118',
      taxId: 'EIN-84-2938475',
      website: 'https://novatech.demo.com',
      currency: 'USD',
      language: 'English (US)',
      timezone: 'America/New_York',
      inventoryStartDate: '2026-01-01',
      fiscalYear: 'January - December',
      valuationMethod: 'Weighted Average',
      inventoryType: 'Sell across multiple channels',
      inventoryCapabilities: ['Low-stock automated alerts', 'Barcode & SKU labeling', 'Multi-user team roles'],
      skuScale: '1,000 – 10,000 SKUs',
      salesChannels: ['Own Online Store', 'Marketplaces', 'B2B Wholesale'],
    },
    aiQueriesLimit: 100,
    users: [
      { name: 'Sarah Jenkins', email: 'owner@novatech.demo.com', role: 'owner', jobTitle: 'Founder & CEO', phone: '+1 212 555 0101' },
      { name: 'David Chen', email: 'manager@novatech.demo.com', role: 'manager', jobTitle: 'Inventory Lead', phone: '+1 212 555 0102' },
      { name: 'Emily Brooks', email: 'staff@novatech.demo.com', role: 'staff', jobTitle: 'Fulfillment Specialist', phone: '+1 212 555 0103' },
    ],
    products: [
      { sku: 'NT-USB-C', name: 'USB-C 100W Braided Cable (2m)', description: 'Fast-charging PD cable.', unit: 'pcs', costPrice: 4.5, sellPrice: 14.99, taxPct: 8.88, reorderLevel: 50, initialStock: 340 },
      { sku: 'NT-HUB-7', name: '7-in-1 USB-C Aluminum Hub', description: 'HDMI 4K, SD, 3x USB-A, PD pass-through.', unit: 'pcs', costPrice: 18, sellPrice: 44.99, taxPct: 8.88, reorderLevel: 20, initialStock: 12 }, // low stock
      { sku: 'NT-KB-MEC', name: 'Compact Mechanical Keyboard', description: 'Hot-swappable wireless 75% keyboard.', unit: 'pcs', costPrice: 42, sellPrice: 99.0, taxPct: 8.88, reorderLevel: 15, initialStock: 64 },
      { sku: 'NT-MSE-ERG', name: 'Wireless Ergonomic Mouse', description: 'Quiet click Bluetooth mouse.', unit: 'pcs', costPrice: 14, sellPrice: 34.5, taxPct: 8.88, reorderLevel: 25, initialStock: 98 },
      { sku: 'NT-CHG-65', name: '65W GaN Dual-Port Wall Charger', description: 'Compact travel charger.', unit: 'pcs', costPrice: 15, sellPrice: 39.99, taxPct: 8.88, reorderLevel: 20, initialStock: 0 }, // out of stock
      { sku: 'NT-STD-AL', name: 'Adjustable Aluminum Laptop Stand', description: 'Foldable ventilated stand.', unit: 'pcs', costPrice: 11, sellPrice: 29.99, taxPct: 8.88, reorderLevel: 15, initialStock: 75 },
    ],
    customers: [
      { name: 'Apex Tech Retail', email: 'purchasing@apextech.demo.com', phone: '+1 415 555 0190', billingAddress: '500 Market St, San Francisco, CA 94105', shippingAddress: '1200 Harbor Way, Richmond, CA 94804', taxId: 'CA-994812' },
      { name: 'Hudson Coworking Labs', email: 'ops@hudsonlabs.demo.com', phone: '+1 212 555 0148', billingAddress: '110 Hudson St, New York, NY 10013', shippingAddress: '110 Hudson St, New York, NY 10013' },
      { name: 'ByteHub Online', email: 'vendor@bytehub.demo.com', phone: '+1 312 555 0175', billingAddress: '233 S Wacker Dr, Chicago, IL 60606', shippingAddress: '233 S Wacker Dr, Chicago, IL 60606' },
      { name: 'New Lead Corp', email: 'lead@newlead.demo.com', phone: '+1 646 555 0123', billingAddress: '100 Wall St, New York, NY 10005', notes: 'Prospect with 0 orders yet.' },
    ],
    seedHistory: { days: 180, includeAnomalies: false, includeAllStatuses: true },
  },

  {
    slug: 'vf-test-spiceroute-foods',
    name: 'SpiceRoute Foods (Cold-Start Demo)',
    plan: 'free',
    organization: {
      legalName: 'SpiceRoute Foods LLP',
      industry: 'Food & Beverage',
      businessSize: 'Small (2–20)',
      country: 'India',
      state: 'Karnataka',
      city: 'Bengaluru',
      addressLine1: '19 Indiranagar 100ft Road',
      postalCode: '560038',
      taxId: '29AAFCS7788P1Z2',
      currency: 'INR',
      language: 'English (India)',
      timezone: 'Asia/Kolkata',
      inventoryStartDate: '2026-12-01',
      fiscalYear: 'April - March',
      valuationMethod: 'FIFO',
      inventoryType: 'Retail & POS billing',
      inventoryCapabilities: ['Low-stock automated alerts'],
      skuScale: 'Under 100 SKUs',
      salesChannels: ['Walk-in / Counter'],
    },
    aiQueriesLimit: 20,
    users: [
      { name: 'Ananya Rao', email: 'owner@spiceroute.demo.com', role: 'owner', jobTitle: 'Co-Founder', phone: '+91 99000 12345' },
    ],
    products: [
      { sku: 'SR-CHAI-250', name: 'Masala Chai Blend 250g', description: 'Small-batch Assam tea with cardamom.', unit: 'pcs', costPrice: 120, sellPrice: 240, taxPct: 5, reorderLevel: 15, initialStock: 8 }, // low stock
      { sku: 'SR-COF-500', name: 'Filter Coffee Roast 500g', description: 'Chikmagalur Arabica blend.', unit: 'pcs', costPrice: 210, sellPrice: 390, taxPct: 5, reorderLevel: 10, initialStock: 25 },
      { sku: 'SR-HON-000', name: 'Wild Forest Honey 1kg (Out)', description: 'Zero stock test product.', unit: 'kg', costPrice: 320, sellPrice: 550, taxPct: 0, reorderLevel: 5, initialStock: 0 }, // zero stock + zero sales
    ],
    customers: [
      { name: 'Cafe Blossom', email: 'cafe@blossom.demo.com', phone: '+91 99001 11223', billingAddress: 'Church Street, Bengaluru 560001' },
      { name: 'Fresh Prospect Store', email: 'fresh@store.demo.com', phone: '+91 99002 44556', notes: 'Customer with 0 orders yet.' },
    ],
    seedHistory: { days: 3, includeAnomalies: false, includeAllStatuses: false },
  },
];

module.exports = { TEST_COMPANIES, TEST_SLUG_PREFIX, TEST_DEFAULT_PASSWORD };
