export const VF_COLORS = {
  ink: '#050E1C',
  concrete: '#FBF3E4',
  indigo: '#B8382B',
  carton: '#C68B59',
  cartonTop: '#D8A273',
  cartonSide: '#A46F42',
  amber: '#F5A524',
  green: '#1F9D6B',
};

/**
 * Theme-specific palettes for the godown 3D scene and its SVG fallback.
 * Dark mode keeps the original night-godown look; light mode uses a sunlit
 * cream floor, warm studio lighting and lighter steel/wood racks.
 */
export const GODOWN_PALETTES = {
  dark: {
    mode: 'dark',
    floorTop: '#0B1D38',
    floorEdge: '#061124',
    floorUnder: '#030A16',
    floorStroke: '#1B3559',
    aisleLine: '#2E4E7A',
    frame: '#1B3559',
    shelf: '#0F213D',
    shelfLabel: '#274770',
    bayIdle: '#11284A',
    terminal: '#0E2240',
    ambientColor: '#7B97C4',
    ambientIntensity: 0.44,
    directionalColor: '#8FB0E0',
    directionalIntensity: 0.32,
    torchColor: '#FFE2D8',
    torchIntensity: 95,
    shadowColor: '#02060E',
    shadowOpacity: 0.55,
    svg: {
      glowStart: '#FF6F61',
      glowMid: '#FF6F61',
      glowEnd: '#050E1C',
      glowStartOpacity: 0.28,
      glowMidOpacity: 0.06,
      floorTop: '#0B1D38',
      floorStroke: '#1B3559',
      floorLeft: '#061124',
      floorRight: '#030A16',
      guide: '#FBF3E4',
      guideOpacity: 0.1,
      bayIdle: '#FF6F61',
      bayIdleOpacity: 0.14,
      rackPad: '#142A4A',
      rackPadOpacity: 0.3,
      rackStroke: '#274770',
      rackPadStroke: '#274770',
      lowPadStroke: '#F5A524',
      bayStroke: '#FF6F61',
    },
  },
  light: {
    mode: 'light',
    floorTop: '#EFE0C6',
    floorEdge: '#DCC8A8',
    floorUnder: '#CBB38E',
    floorStroke: '#C9B08B',
    aisleLine: '#C2A985',
    frame: '#3B536F',
    shelf: '#E3CDAE',
    shelfLabel: '#8C6A48',
    bayIdle: '#D9C4A2',
    terminal: '#CDB28D',
    ambientColor: '#FFF4E5',
    ambientIntensity: 1.15,
    directionalColor: '#FFF1DA',
    directionalIntensity: 0.75,
    torchColor: '#FFD9CC',
    torchIntensity: 38,
    shadowColor: '#6B4F35',
    shadowOpacity: 0.28,
    svg: {
      glowStart: '#FF6F61',
      glowMid: '#FF8A7D',
      glowEnd: '#F5E9D6',
      glowStartOpacity: 0.24,
      glowMidOpacity: 0.1,
      floorTop: '#F3E4CB',
      floorStroke: '#C9B08B',
      floorLeft: '#DCC8A8',
      floorRight: '#CBB28D',
      guide: '#050E1C',
      guideOpacity: 0.12,
      bayIdle: '#B8382B',
      bayIdleOpacity: 0.12,
      rackPad: '#C68B59',
      rackPadOpacity: 0.26,
      rackStroke: '#B89B78',
      rackPadStroke: '#B89B78',
      lowPadStroke: '#D18A0F',
      bayStroke: '#B8382B',
    },
  },
};

const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function formatINR(amount) {
  return inrWholeFormatter.format(Number(amount) || 0);
}

export const GODOWN_RACKS = [
  {
    id: 'A1',
    sku: 'RICE-BAS-25',
    name: 'Basmati Rice 25 kg',
    unit: 'bags',
    baseStock: 46,
    postOrderStock: 6,
    reorderLevel: 20,
    suggestedReorder: 80,
    unitPrice: 1900,
    taxPct: 5,
    position: [-2.6, 0, -1.6],
    baseCount: 6,
    postCount: 2,
    isHeroTarget: true,
    daysLeftAfter: 2,
  },
  {
    id: 'A2',
    sku: 'OIL-SUN-15',
    name: 'Sunflower Oil 15 L',
    unit: 'tins',
    baseStock: 54,
    postOrderStock: 42,
    reorderLevel: 18,
    suggestedReorder: 0,
    unitPrice: 2000,
    taxPct: 5,
    position: [-0.4, 0, -1.6],
    baseCount: 6,
    postCount: 5,
    isHeroTarget: false,
    daysLeftAfter: 16,
  },
  {
    id: 'A3',
    sku: 'SOAP-NEEM-48',
    name: 'Neem Soap Carton (48)',
    unit: 'cartons',
    baseStock: 82,
    postOrderStock: 72,
    reorderLevel: 25,
    suggestedReorder: 0,
    unitPrice: 1200,
    taxPct: 18,
    position: [1.8, 0, -1.6],
    baseCount: 7,
    postCount: 6,
    isHeroTarget: false,
    daysLeftAfter: 24,
  },
  {
    id: 'B1',
    sku: 'TEA-ASSAM-10',
    name: 'Assam Leaf Tea 10 kg',
    unit: 'cartons',
    baseStock: 14,
    postOrderStock: 14,
    reorderLevel: 20,
    suggestedReorder: 40,
    unitPrice: 1650,
    taxPct: 5,
    position: [-2.6, 0, 1.3],
    baseCount: 2,
    postCount: 2,
    isHeroTarget: false,
    daysLeftAfter: 5,
  },
  {
    id: 'B2',
    sku: 'DAL-TOOR-30',
    name: 'Toor Dal 30 kg',
    unit: 'bags',
    baseStock: 68,
    postOrderStock: 68,
    reorderLevel: 24,
    suggestedReorder: 0,
    unitPrice: 3200,
    taxPct: 5,
    position: [-0.4, 0, 1.3],
    baseCount: 5,
    postCount: 5,
    isHeroTarget: false,
    daysLeftAfter: 21,
  },
  {
    id: 'B3',
    sku: 'FLOUR-ATTA-10',
    name: 'Chakki Atta 10 kg',
    unit: 'bags',
    baseStock: 110,
    postOrderStock: 110,
    reorderLevel: 30,
    suggestedReorder: 0,
    unitPrice: 440,
    taxPct: 0,
    position: [1.8, 0, 1.3],
    baseCount: 8,
    postCount: 8,
    isHeroTarget: false,
    daysLeftAfter: 29,
  },
];

export const HERO_PHASES = [
  {
    id: 'idle',
    label: 'Ready',
    sku: 'RICE-BAS-25',
    itemName: 'Basmati Rice 25 kg',
    qty: 46,
    delta: null,
    status: 'In stock',
    tone: 'neutral',
    orderNo: 'VF-2048',
    customer: 'Mehta Kirana Wholesale',
    note: 'Awaiting next order',
  },
  {
    id: 'order',
    label: 'Order arrived',
    sku: 'RICE-BAS-25',
    itemName: 'Basmati Rice 25 kg',
    qty: 46,
    delta: -40,
    status: 'Ordered',
    tone: 'indigo',
    orderNo: 'VF-2048',
    customer: 'Mehta Kirana Wholesale',
    note: '40 bags requested · ₹76,000',
  },
  {
    id: 'pick',
    label: 'Leaving shelf',
    sku: 'RICE-BAS-25',
    itemName: 'Basmati Rice 25 kg',
    qty: 6,
    delta: -40,
    status: 'Fulfilling',
    tone: 'indigo',
    orderNo: 'VF-2048',
    customer: 'Mehta Kirana Wholesale',
    note: 'Stock movement recorded (-40)',
  },
  {
    id: 'invoice',
    label: 'Invoice out',
    sku: 'RICE-BAS-25',
    itemName: 'Basmati Rice 25 kg',
    qty: 6,
    delta: -40,
    status: 'Fulfilled',
    tone: 'green',
    orderNo: 'VF-2048',
    customer: 'Mehta Kirana Wholesale',
    note: 'Invoice ready · ₹1,19,160',
  },
  {
    id: 'reorder',
    label: 'Low stock alert',
    sku: 'RICE-BAS-25',
    itemName: 'Basmati Rice 25 kg',
    qty: 6,
    delta: -40,
    status: 'Low stock',
    tone: 'amber',
    orderNo: 'VF-2048',
    customer: 'Mehta Kirana Wholesale',
    note: 'Reorder 80 bags suggested',
  },
];

export const SAMPLE_ORDER = {
  orderNo: 'VF-2048',
  date: '22 Dec 2026',
  customer: 'Mehta Kirana Wholesale',
  city: 'Pune, Maharashtra',
  items: [
    { sku: 'RICE-BAS-25', name: 'Basmati Rice 25 kg', qty: 40, unitPrice: 1900, taxPct: 5, lineTotal: 76000 },
    { sku: 'OIL-SUN-15', name: 'Sunflower Oil 15 L', qty: 12, unitPrice: 2000, taxPct: 5, lineTotal: 24000 },
    { sku: 'SOAP-NEEM-48', name: 'Neem Soap Carton (48)', qty: 10, unitPrice: 1200, taxPct: 18, lineTotal: 12000 },
  ],
  taxBreakup: [
    { rate: 5, taxable: 100000, tax: 5000 },
    { rate: 18, taxable: 12000, tax: 2160 },
  ],
  subtotal: 112000,
  tax: 7160,
  total: 119160,
  amountInWords: 'One Lakh Nineteen Thousand One Hundred Sixty Rupees Only',
};

export const STOCK_MOVEMENTS_SAMPLE = [
  { id: 'm1', time: '10:42 AM', sku: 'RICE-BAS-25', type: 'Order dispatch', change: -40, after: 6, ref: 'VF-2048' },
  { id: 'm2', time: '10:42 AM', sku: 'OIL-SUN-15', type: 'Order dispatch', change: -12, after: 42, ref: 'VF-2048' },
  { id: 'm3', time: '10:42 AM', sku: 'SOAP-NEEM-48', type: 'Order dispatch', change: -10, after: 72, ref: 'VF-2048' },
  { id: 'm4', time: '09:15 AM', sku: 'FLOUR-ATTA-10', type: 'Stock adjustment', change: 20, after: 110, ref: 'ADJ-104' },
];

export const FORECAST_DATA = {
  7: {
    horizon: 7,
    predictedUnits: {
      'RICE-BAS-25': 26,
      'TEA-ASSAM-10': 19,
    },
    reorderQty: {
      'RICE-BAS-25': 40,
      'TEA-ASSAM-10': 25,
    },
    coverDays: {
      'RICE-BAS-25': 2,
      'TEA-ASSAM-10': 5,
    },
    bars: [22, 18, 25, 29, 24, 31, 26],
    labels: ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'],
  },
  14: {
    horizon: 14,
    predictedUnits: {
      'RICE-BAS-25': 58,
      'TEA-ASSAM-10': 38,
    },
    reorderQty: {
      'RICE-BAS-25': 80,
      'TEA-ASSAM-10': 40,
    },
    coverDays: {
      'RICE-BAS-25': 2,
      'TEA-ASSAM-10': 5,
    },
    bars: [20, 24, 29, 32, 26, 35, 38],
    labels: ['D2', 'D4', 'D6', 'D8', 'D10', 'D12', 'D14'],
  },
  30: {
    horizon: 30,
    predictedUnits: {
      'RICE-BAS-25': 124,
      'TEA-ASSAM-10': 82,
    },
    reorderQty: {
      'RICE-BAS-25': 140,
      'TEA-ASSAM-10': 90,
    },
    coverDays: {
      'RICE-BAS-25': 2,
      'TEA-ASSAM-10': 5,
    },
    bars: [24, 31, 36, 42, 39, 46, 48],
    labels: ['W1', 'W1.5', 'W2', 'W2.5', 'W3', 'W3.5', 'W4'],
  },
};

export const STORY_STEPS = [
  {
    id: 'order',
    step: '01',
    title: 'Take the order.',
    body: 'Pick a customer and products; totals calculate as you go.',
    camera: { pos: [9, 8.2, 9.5], zoom: 54, target: [-0.2, 0.7, -0.3] },
    highlightRack: 'A1',
    showCartonMoving: false,
    showInvoice: false,
    lowStockActive: false,
    dispatched: false,
  },
  {
    id: 'stock',
    step: '02',
    title: 'Stock updates.',
    body: 'Every change is recorded in stock movements.',
    camera: { pos: [6.8, 7.6, 8.8], zoom: 58, target: [-0.6, 0.8, -0.4] },
    highlightRack: 'A1',
    showCartonMoving: true,
    showInvoice: false,
    lowStockActive: false,
    dispatched: false,
  },
  {
    id: 'invoice',
    step: '03',
    title: 'Send the invoice.',
    body: 'Print or save as PDF, with tax rate breakup and amount in words.',
    camera: { pos: [9.8, 7.4, 7.2], zoom: 60, target: [1.6, 0.8, 0.2] },
    highlightRack: null,
    showCartonMoving: false,
    showInvoice: true,
    lowStockActive: false,
    dispatched: true,
  },
  {
    id: 'reorder',
    step: '04',
    title: 'Reorder in time.',
    body: 'Low-stock list and 7, 14 or 30 day forecasts.',
    camera: { pos: [8.4, 9.6, 10.2], zoom: 52, target: [-1.4, 0.6, 0.1] },
    highlightRack: 'B1',
    showCartonMoving: false,
    showInvoice: true,
    lowStockActive: true,
    dispatched: true,
  },
];

export function detect3DCapability() {
  if (typeof window === 'undefined') {
    return { canRender3D: false, reason: 'ssr' };
  }

  try {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return { canRender3D: false, reason: 'reduced-motion' };
    }
  } catch {
    // ignore
  }

  // Weak device heuristic: very low CPU cores or <= 2 GB RAM
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : null;
  const mem = typeof navigator !== 'undefined' ? navigator.deviceMemory : null;
  if ((cores && cores <= 2) || (mem && mem <= 2)) {
    return { canRender3D: false, reason: 'low-power' };
  }

  // WebGL probe
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true }) ||
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: true }) ||
      canvas.getContext('experimental-webgl');
    if (!gl) {
      return { canRender3D: false, reason: 'no-webgl' };
    }
    const loseExt = gl.getExtension('WEBGL_lose_context');
    if (loseExt) loseExt.loseContext();
  } catch {
    return { canRender3D: false, reason: 'no-webgl' };
  }

  return { canRender3D: true, reason: 'ok' };
}
