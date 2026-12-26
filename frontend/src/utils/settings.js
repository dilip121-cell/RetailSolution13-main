// Central settings store — persisted in localStorage so non-technical users
// can self-configure the firm name, bill template, WhatsApp message, barcode
// sticker layout and display preferences from the Settings App. All apps
// read from `getSettings()`; the Settings App writes via `saveSettings()`
// which also emits a `rsolns:settings-changed` window event so live screens
// can re-render without a full reload.
// Resolve the physical paper dimensions (mm) for the active Settings.
// Returns { rawW, rawH (null if roll), isFixedSheet, slipW, slipH (null if roll) }
// where slipW/H are the post-6mm-inset values the bill template actually paints.
const SHRINK_MM = 6;
export const getPaperDims = (settings) => {
  const w = settings?.bill?.paperWidth || '106x146';
  let rawW, rawH;
  if (w === '58mm')      { rawW = 58;  rawH = null; }
  else if (w === '80mm') { rawW = 80;  rawH = null; }
  else if (w === 'A5')   { rawW = 148; rawH = 210; }
  else if (w === 'custom') {
    rawW = Math.max(Number(settings?.bill?.customWidthMm) || 106, 40);
    const ch = Number(settings?.bill?.customHeightMm) || 0;
    rawH = ch > 0 ? ch : null;
  }
  else /* 106x146 default */ { rawW = 106; rawH = 146; }

  const slipW = Math.max(rawW - SHRINK_MM, 30);
  const slipH = rawH ? Math.max(rawH - SHRINK_MM, 30) : null;
  return { rawW, rawH, isFixedSheet: rawH != null, slipW, slipH, SHRINK_MM };
};

const KEY = 'rsolns_settings_v1';

// Build the CSS fragment that positions the slip on the printed page based
// on the user's chosen horizontal + vertical anchor in Settings, then nudges
// it from THAT anchor by the offsetMm value (so you pick the FIXED side and
// slide the slip in / out from the unselected side). Returns an object with
// `bodyCss` (applied to <body>) and `sheetMarginCss` (applied to `.sheet`)
// so all three printable templates (bill, salary slip, GR slip) share one
// positioning algorithm.
export const getSlipPositionCSS = (s, dims) => {
  const hAlign = (s?.bill?.horizontalAlign || 'center'); // left | center | right
  const vAlign = (s?.bill?.verticalAlign || 'top');      // top  | center | bottom
  const hOff   = Number(s?.bill?.horizontalOffsetMm || 0);
  const vOff   = Number(s?.bill?.verticalOffsetMm || 0);
  const safety = Number(s?.bill?.safetyTopMm || 0);

  // ---- Horizontal -----------------------------------------------------
  // text-align on the body wins because `.sheet` is inline-flex.
  let ta = 'center';
  let mLeft = 'auto', mRight = 'auto', extraSheet = '';
  if (hAlign === 'left') {
    ta = 'left';
    // Push the sheet away from the LEFT edge by `hOff` mm — the right side
    // of the page is the "unselected side" that gets shrunk as hOff grows.
    mLeft = `${hOff}mm`;
    mRight = 'auto';
  } else if (hAlign === 'right') {
    ta = 'right';
    mLeft = 'auto';
    mRight = `${hOff}mm`;
  } else {
    // Centre: positive hOff slides the sheet right, negative slides left.
    mLeft = 'auto';
    mRight = 'auto';
    if (hOff !== 0) extraSheet = `transform:translateX(${hOff}mm);`;
  }

  // ---- Vertical -------------------------------------------------------
  // Vertical anchoring is meaningful only when the slip has a fixed height
  // (A5, 106 × 146, or Custom with H > 0). On thermal rolls only the TOP
  // anchor matters; the offset still applies as extra top padding.
  //
  // IMPORTANT for multi-page bills: the vertical offset is applied PER
  // SHEET (not on body padding-top) so page 2, page 3 etc. each start at
  // the SAME vertical position on their own A4 — otherwise only page 1
  // would get the offset and subsequent pages would butt against the
  // top edge.
  let mTop = `${safety}mm`;
  if (dims?.isFixedSheet && dims.slipH) {
    if (vAlign === 'top') {
      mTop = `calc(${safety}mm + ${vOff}mm)`;
    } else if (vAlign === 'center') {
      // Centre on A4 (297 mm), then nudge.
      mTop = `calc((297mm - ${dims.slipH}mm) / 2 + ${vOff}mm)`;
    } else if (vAlign === 'bottom') {
      // Sit at the bottom, offset pulls the slip UP (towards top).
      mTop = `calc(297mm - ${dims.slipH}mm - ${vOff}mm)`;
    }
  } else if (vOff !== 0 || safety > 0) {
    mTop = `calc(${safety}mm + ${vOff}mm)`;
  }

  return {
    // body only carries the horizontal text-align now — vertical offset
    // lives on the sheet so every printed page gets it.
    bodyCss: `text-align:${ta};padding-top:0;`,
    sheetMarginCss: `margin:${mTop} ${mRight} 0 ${mLeft};${extraSheet}`,
  };
};

export const DEFAULT_SETTINGS = {
  // Authentication passwords — persisted to MongoDB via /api/app-settings.
  // Defaults match the legacy hardcoded values so behaviour is unchanged
  // until the shopkeeper edits them from Settings → System.
  auth: {
    // Never kept on this side: blank means "unchanged".
    hubPassword: '',
    cashierPassword: '',
    purchasePassword: '',
    dailyPassword: '',
    coPurchasePassword: '',
  },
  // GST rates (in %) — Input GST is the default used by the Purchase wizard
  // for CGST / SGST / IGST fields, Output GST drives the POS billing
  // calculation (taxable = total / (1 + outputGst/100)).
  tax: {
    inputGstRate: 5,
    outputGstRate: 1,
  },
  branding: {
    firmName: 'M. J. COLLECTION',
    salutation: '|| SHREE ||',
    addressLine: 'NEAR CITY POST, LAXMI ROAD, PUNE-411002',
    phone: '8369212669',
    gstin: '27AAZPA4135B1ZW',
    cashierCode: '6153',
  },
  bill: {
    title: 'BILL OF SUPPLY',         // shown left of bill no / date box
    showSPColumn: true,              // SP (salesperson) column
    showCompositTaxPayer: true,
    showGoodsNotTaken: true,
    showExchangeNote: true,
    showSalutation: true,            // toggle "|| SHREE ||"
    showAddressLine: true,           // toggle the address+phone line under firm
    showCustomerOnBill: true,        // print customer name + phone under BILL OF SUPPLY
    showGSTIN: true,                 // print GSTIN footer
    exchangeWindow: '1.00 PM - 4.00 PM',
    footerNote: '',
    paperWidth: '106x146',           // 58mm | 80mm | 106x146 | A5 | custom
    customWidthMm: 106,              // used when paperWidth === 'custom'
    customHeightMm: 146,             // 0 = auto (thermal roll)
    // Slip POSITION on the printer paper. Lets the shopkeeper anchor the
    // bill to a specific edge (or centre) on each axis, then nudge it in
    // millimetres from that anchor — so you pick the FIXED side and slide
    // the slip from the UNSELECTED side. Applies to bill, GR slip and
    // salary slip.
    horizontalAlign: 'center',       // 'left' | 'center' | 'right'
    verticalAlign: 'top',            // 'top' | 'center' | 'bottom' (fixed-sheet only)
    horizontalOffsetMm: 0,           // mm to nudge from the chosen H anchor
    verticalOffsetMm: 0,             // mm to nudge from the chosen V anchor
    // Per-slip fine-tuning. Both expressed as percentages so they survive
    // paper-size changes without re-tuning. salaryScalePct shrinks every
    // font + spacing on the salary slip (100 = no change, 93 ≈ 7% smaller).
    // grOffsetPct pushes the GR slip down by N% of the slip height.
    salaryScalePct: 93,
    grOffsetPct: 5,
    // Vertical safety inset (mm) added at the TOP of the slip — gives the
    // shopkeeper a knob to fix printers that clip the salutation off the
    // top edge. 0 = no extra padding.
    safetyTopMm: 3,
    // Outer & section border / spacing knobs — fully editable from
    // Settings → Bill so the shopkeeper can shrink, fatten or even hide
    // the boundary lines without touching code. Values are in pixels.
    layout: {
      borderThickness: 1.5,          // outer + section box borders
      borderInnerThickness: 1,       // inner table cell borders
      headPadding: 3,                // top header (firm/address) padding
      metaPadding: 5,                // BILL OF SUPPLY block padding
      cellPaddingY: 3,               // table cell vertical padding
      cellPaddingX: 4,               // table cell horizontal padding
      sectionGap: 0,                 // mm gap between sections (0 = flush)
    },
    // Per-section font sizes (in pt). The Bill Design tab in Settings exposes
    // each of these as an inline editable input on a live bill preview so
    // shopkeepers can dial in the exact look without re-printing.
    fonts: {
      salutation: 10,
      firm: 22,
      address: 9,
      title: 13,
      meta: 11,
      itemHeader: 10,
      itemRow: 11,
      partBc: 9,
      partDesc: 8.5,
      customer: 10.5,
      pay: 11,
      totals: 11,
      grandTotal: 12,
      terms: 8.5,
      cashier: 9.5,
      gstin: 10,
    },
  },
  whatsapp: {
    enabled: true,
    thankYouTemplate:
`Namaste {customer_name},

Thank you for shopping at {firm_name}!

Bill #: {bill_no}
Amount: ₹{total}
Date: {date}
{loyalty_block}
We appreciate your visit — see you again soon!`,
  },
  barcode: {
    showFirmName: true,
    barcodeHeightMm: 6.5,    // bars height inside the sticker
    fitOnLeft: true,         // fit shown on left under item (always true after redesign)
    // Horizontal inset (mm) applied on BOTH sides of the row that sits below
    // the barcode (Brand/Item/Fit on the left · Size/MRP on the right).
    // Increase to pull the two columns closer to the centre of the sticker.
    belowSideInsetMm: 1,
    // Per-element font sizes (in pt) for the printed barcode sticker. Live
    // previewed and editable from the Barcode Sticker tab in Settings.
    fonts: {
      firm: 8.5,
      code: 6,
      brand: 7.5,
      item: 7,
      fit: 6.5,
      size: 9,
      mrp: 9,
    },
  },
  display: {
    resolutionId: '1344x768',
    defaultTheme: 'light',   // 'light' | 'dark'
  },
  // Master lists — captured when the shopkeeper types a new value in the
  // Add-Item wizard's Fit / Brand / Colour fields. Persisted server-side so
  // the same dropdown suggestions appear on every device.
  masters: {
    brands: [],
    fits: [],
    colours: [],
  },
};

const deepMerge = (a, b) => {
  if (!b) return a;
  if (typeof a !== 'object' || a === null || Array.isArray(a)) return b ?? a;
  const out = { ...a };
  Object.keys(b).forEach((k) => {
    out[k] = deepMerge(a?.[k], b[k]);
  });
  return out;
};

export const getSettings = () => {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return deepMerge(DEFAULT_SETTINGS, JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
};

export const saveSettings = (patch) => {
  const next = deepMerge(getSettings(), patch || {});
  // New passwords go to the server below but are not stored in the browser.
  localStorage.setItem(KEY, JSON.stringify({ ...next, auth: DEFAULT_SETTINGS.auth }));
  window.dispatchEvent(new CustomEvent('rsolns:settings-changed', { detail: next }));
  // Fire-and-forget sync to backend so the server-side passwords + GST
  // rates stay aligned with what the shopkeeper just saved. Failures are
  // logged but never block the local save.
  syncToServer(next).catch(() => { /* offline / network — ignore */ });
  return next;
};

// ---- Backend sync ---------------------------------------------------
// These slices are pushed to the server (and pulled back at boot) so that
// non-technical shopkeepers see the same passwords / GST / bill layout /
// barcode design / firm branding / WhatsApp template / masters
// (Fit / Brand / Colour dropdowns) on every device they log in from.
// Only `display` stays per-device because it holds screen-resolution + theme
// preferences that are legitimately device-specific.
const SERVER_KEYS = ['auth', 'tax', 'branding', 'bill', 'whatsapp', 'barcode', 'masters', 'birthday', 'alerts'];

const _pickServerSlice = (s) => {
  const out = {};
  SERVER_KEYS.forEach((k) => { if (s?.[k]) out[k] = s[k]; });
  return out;
};

const _apiBase = () => {
  // Prefer the runtime-injected desktop backend URL (Electron preload sets
  // window.APP_CONFIG.backendUrl to the local http://127.0.0.1:<port>). Fall
  // back to the CRA build-time REACT_APP_BACKEND_URL for the web version.
  const runtime = (typeof window !== 'undefined' && window.APP_CONFIG && window.APP_CONFIG.backendUrl) || '';
  const buildTime = (typeof process !== 'undefined' && process.env && process.env.REACT_APP_BACKEND_URL) || '';
  const url = runtime || buildTime;
  return url ? `${url}/api` : '/api';
};

export const syncToServer = async (settings) => {
  try {
    const res = await fetch(`${_apiBase()}/app-settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(_pickServerSlice(settings)),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  }
};

// Called once at app boot — pulls the authoritative auth + tax slice from
// the server and merges it into localStorage so every login picks up the
// latest passwords / GST rates even on a fresh device.
export const loadSettingsFromServer = async () => {
  try {
    const res = await fetch(`${_apiBase()}/app-settings`);
    if (!res.ok) return null;
    const remote = await res.json();
    const merged = { ...deepMerge(getSettings(), remote || {}), auth: DEFAULT_SETTINGS.auth };
    localStorage.setItem(KEY, JSON.stringify(merged));
    window.dispatchEvent(new CustomEvent('rsolns:settings-changed', { detail: merged }));
    return merged;
  } catch (e) {
    return null;
  }
};

export const resetSettings = () => {
  localStorage.removeItem(KEY);
  window.dispatchEvent(new CustomEvent('rsolns:settings-changed', { detail: { ...DEFAULT_SETTINGS } }));
  return { ...DEFAULT_SETTINGS };
};

// Add newly-typed Fit / Brand / Colour values into the persisted `masters`
// slice so they show up as dropdown suggestions on every device. Case-
// insensitive de-dupe. Safe to call with empty/undefined strings — those
// are just ignored. Returns the updated masters object for callers that
// want to render immediately without waiting for the settings-changed
// event to bubble.
export const recordMasters = ({ brand, fit, colour } = {}) => {
  const s = getSettings();
  const m = { ...(s.masters || { brands: [], fits: [], colours: [] }) };
  const brands = Array.isArray(m.brands) ? [...m.brands] : [];
  const fits = Array.isArray(m.fits) ? [...m.fits] : [];
  const colours = Array.isArray(m.colours) ? [...m.colours] : [];
  const norm = (v) => String(v || '').trim();
  const has = (arr, v) => arr.some((x) => x.toLowerCase() === v.toLowerCase());
  const b = norm(brand); if (b && !has(brands, b)) brands.push(b);
  const f = norm(fit); if (f && !has(fits, f)) fits.push(f);
  const c = norm(colour); if (c && !has(colours, c)) colours.push(c);
  const updated = { brands, fits, colours };
  const changed =
    brands.length !== (m.brands || []).length ||
    fits.length !== (m.fits || []).length ||
    colours.length !== (m.colours || []).length;
  if (changed) saveSettings({ masters: updated });
  return updated;
};

// React hook — re-renders consumers when settings change anywhere in the app.
import { useEffect, useState } from 'react';
export const useSettings = () => {
  const [s, setS] = useState(getSettings);
  useEffect(() => {
    const handler = (e) => setS(e.detail || getSettings());
    window.addEventListener('rsolns:settings-changed', handler);
    return () => window.removeEventListener('rsolns:settings-changed', handler);
  }, []);
  return s;
};
