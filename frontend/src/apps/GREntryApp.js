import React, { useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import { saveAs } from 'file-saver';
import {
  Plus, Save, X, Trash2, Search, Package, FileText, Send,
  Download, Eye, ChevronLeft, ChevronRight, RefreshCw, Barcode as BarcodeIcon,
  Printer
} from 'lucide-react';
import { AppWrapper, API } from '../App';
import { buildStyledCreditNoteHTML } from '../utils/exportUtils';
import { toast } from 'sonner';
import { printGRSlip } from '../utils/grSlip';
import NotEnoughBalanceDialog from '../components/NotEnoughBalanceDialog';

const emptyPoForm = () => ({
  supplier: '', invoice_no: '', invoice_date: '', ref_invoice: '',
  gross: 0, discount: 0, cgst: 0, sgst: 0, gst_amount: 0,
  round_off: 0, net: 0, ref_items: [],
  entry_mode: 'manual', returned_barcodes: [],
  settled: false, pushed: false, pushed_at: '', pushed_to_id: '',
});

const emptyCoForm = () => ({
  supplier: '', challan: '', date: '', items: [], total_qty: 0,
  final_amount: 0, discount: 0, note: '',
  entry_mode: 'manual', returned_barcodes: [],
  settled: false, pushed: false, pushed_at: '', pushed_to_id: '',
});

const fmtINR = (n) => '₹' + (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const GREntryApp = ({ onBack, isDarkMode, toggleTheme, onOpenApp }) => {
  const [activeTab, setActiveTab] = useState('po');
  const [suppliers, setSuppliers] = useState([]);
  const [coSuppliers, setCoSuppliers] = useState([]);
  const [items, setItems] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [coPurchases, setCoPurchases] = useState([]);
  const [poGrs, setPoGrs] = useState([]);
  const [coGrs, setCoGrs] = useState([]);

  const [poForm, setPoForm] = useState(emptyPoForm());
  const [coForm, setCoForm] = useState(emptyCoForm());
  const [editingPoId, setEditingPoId] = useState(null);
  const [editingCoId, setEditingCoId] = useState(null);

  const [reportView, setReportView] = useState('po'); // 'po' | 'co'
  const [searchPo, setSearchPo] = useState('');
  const [searchCo, setSearchCo] = useState('');
  const [dateFilter, setDateFilter] = useState({ from: '', to: '' });

  // Barcode scanning state (shared by PO + CO entry tabs)
  const [poBcInput, setPoBcInput] = useState('');
  const [coBcInput, setCoBcInput] = useState('');
  const [bcError, setBcError] = useState('');
  // Stock-alert popup — shown when a scanned barcode can't be returned to the
  // supplier (unknown / already returned / lookup failure).
  const [stockAlert, setStockAlert] = useState(null);
  // Per-barcode pricing details captured at scan-time, used to auto-calc
  // gross / discount / cgst / sgst totals in the GR form. Maps code -> {pp,pd,cg,sg}
  const [poBcDetails, setPoBcDetails] = useState({});
  const [coBcDetails, setCoBcDetails] = useState({});
  const poBcRef = useRef(null);
  const coBcRef = useRef(null);

  // Push preview modal state
  const [pushPreview, setPushPreview] = useState(null); // { kind, entry, result } | null

  // Theme classes
  const cardClass = isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-white border-gray-300 shadow-sm';
  const inputClass = isDarkMode ? 'bg-slate-700 border-slate-600 text-white' : 'bg-white border-gray-300 text-gray-900';
  const labelClass = isDarkMode ? 'text-slate-400' : 'text-gray-600';
  const textClass = isDarkMode ? 'text-white' : 'text-gray-900';
  const tabBgClass = isDarkMode ? 'bg-slate-800/50' : 'bg-gray-100';
  const tabInactive = isDarkMode ? 'text-slate-400 hover:bg-slate-700' : 'text-gray-600 hover:bg-gray-200';
  const tableHeaderClass = isDarkMode ? 'text-slate-400 border-slate-700' : 'text-gray-600 border-gray-300';
  const tableRowClass = isDarkMode ? 'text-white border-slate-700/50 hover:bg-slate-700/30' : 'text-gray-900 border-gray-200 hover:bg-gray-50';

  const tabs = [
    { id: 'po', name: 'PO Goods Return', icon: Package },
    { id: 'co', name: 'CO Goods Return', icon: Package },
    { id: 'reports', name: 'Reports', icon: FileText }
  ];

  const loadData = useCallback(async () => {
    try {
      const [supRes, itRes, purRes, coPurRes, poGrRes, coGrRes] = await Promise.all([
        axios.get(`${API}/suppliers`),
        axios.get(`${API}/items`),
        axios.get(`${API}/purchases`),
        axios.get(`${API}/co-purchases`),
        axios.get(`${API}/standalone-grs`),
        axios.get(`${API}/standalone-co-grs`)
      ]);
      setSuppliers(supRes.data);
      setCoSuppliers((await axios.get(`${API}/co-suppliers`)).data);
      setItems(itRes.data);
      setPurchases(purRes.data);
      setCoPurchases(coPurRes.data);
      setPoGrs(poGrRes.data);
      setCoGrs(coGrRes.data);
    } catch (e) {
      console.error('GR Entry load error:', e);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  // Refresh data whenever user switches to a different tab to ensure
  // supplier/invoice/challan lists are always in sync with Purchase & CO Purchase apps
  useEffect(() => { loadData(); }, [activeTab, loadData]);

  // ---- PO GR Calculations ----
  const recalcPo = (data) => {
    const gross = parseFloat(data.gross) || 0;
    const discPct = parseFloat(data.discount) || 0;
    // CGST and SGST are now in RUPEES (₹) instead of percentage
    const cgstAmt = parseFloat(data.cgst) || 0;
    const sgstAmt = parseFloat(data.sgst) || 0;
    const roundOff = parseFloat(data.round_off) || 0;
    const taxable = gross - (gross * discPct) / 100;
    const gst = cgstAmt + sgstAmt;
    const net = taxable + gst + roundOff;
    return { ...data, gst_amount: gst, net };
  };

  const addPoRefItem = () => setPoForm(prev => ({
    ...prev,
    ref_items: [...prev.ref_items, { item: '', qty: 0, purchase_price: 0, purchase_discount: 0, net_price: 0, mrp: 0 }],
  }));
  const updatePoRefItem = (idx, field, value) => {
    setPoForm(prev => {
      const next = [...prev.ref_items];
      const row = { ...next[idx] };
      if (['qty', 'purchase_price', 'purchase_discount', 'net_price', 'mrp'].includes(field)) {
        row[field] = parseFloat(value) || 0;
        // Auto-recompute net_price from pp & pd whenever either changes
        if (field === 'purchase_price' || field === 'purchase_discount') {
          const pp = parseFloat(row.purchase_price) || 0;
          const pd = parseFloat(row.purchase_discount) || 0;
          row.net_price = Number((pp - (pp * pd) / 100).toFixed(2));
        }
      } else {
        row[field] = value;
      }
      next[idx] = row;
      return { ...prev, ref_items: next };
    });
  };
  const removePoRefItem = (idx) => setPoForm(prev => ({ ...prev, ref_items: prev.ref_items.filter((_, i) => i !== idx) }));

  const savePoGR = async () => {
    if (!poForm.supplier || !poForm.invoice_no) {
      alert('Supplier and GR Note No are required'); return;
    }
    try {
      if (editingPoId) {
        await axios.put(`${API}/standalone-grs/${editingPoId}`, poForm);
      } else {
        await axios.post(`${API}/standalone-grs`, poForm);
      }
      await loadData();
      printGRSlip({ entry: poForm, kind: 'po', supplier: poForm.supplier });
      resetPo();
      toast.success('PO Goods Return saved');
    } catch (e) {
      alert('Error saving PO GR');
    }
  };

  const resetPo = () => { setPoForm(emptyPoForm()); setEditingPoId(null); setPoBcDetails({}); setPoBcInput(''); setBcError(''); };

  // ---- CO GR Calculations ----
  const addCoItem = () => setCoForm(prev => {
    const newItems = [...prev.items, { name: '', description: '', qty: 0, rate: 0, total: 0, purchase_price: 0, purchase_discount: 0, net_price: 0, mrp: 0 }];
    return { ...prev, items: newItems, total_qty: 0, final_amount: 0 };
  });
  const updateCoItem = (idx, field, value) => {
    setCoForm(prev => {
      const newItems = [...prev.items];
      const it = { ...newItems[idx] };
      if (['qty', 'rate', 'purchase_price', 'purchase_discount', 'net_price', 'mrp'].includes(field)) {
        it[field] = parseFloat(value) || 0;
        if (field === 'purchase_price' || field === 'purchase_discount') {
          const pp = parseFloat(it.purchase_price) || 0;
          const pd = parseFloat(it.purchase_discount) || 0;
          it.net_price = Number((pp - (pp * pd) / 100).toFixed(2));
          it.rate = it.net_price; // keep rate in sync with net price
        }
        if (field === 'net_price') {
          it.rate = parseFloat(value) || 0;
        }
        // Row total = Qty × Purchase Price (gross). Per-line Disc % only affects
        // net_price/rate for informational/pricing purposes; the overall
        // Purchase Amount must reflect the raw purchase price × qty.
        it.total = (it.qty || 0) * (parseFloat(it.purchase_price) || 0);
      } else {
        it[field] = value;
      }
      newItems[idx] = it;
      const totQty = newItems.reduce((s, x) => s + (x.qty || 0), 0);
      const totAmt = newItems.reduce((s, x) => s + (x.total || 0), 0);
      return { ...prev, items: newItems, total_qty: totQty, final_amount: totAmt };
    });
  };
  const removeCoItem = (idx) => setCoForm(prev => {
    const newItems = prev.items.filter((_, i) => i !== idx);
    const totQty = newItems.reduce((s, x) => s + (x.qty || 0), 0);
    const totAmt = newItems.reduce((s, x) => s + (x.total || 0), 0);
    return { ...prev, items: newItems, total_qty: totQty, final_amount: totAmt };
  });

  const saveCoGR = async () => {
    if (!coForm.supplier || !coForm.challan) {
      alert('Supplier and Challan are required'); return;
    }
    try {
      if (editingCoId) {
        await axios.put(`${API}/standalone-co-grs/${editingCoId}`, coForm);
      } else {
        await axios.post(`${API}/standalone-co-grs`, coForm);
      }
      await loadData();
      printGRSlip({ entry: coForm, kind: 'co', supplier: coForm.supplier });
      resetCo();
      toast.success('CO Goods Return saved');
    } catch (e) {
      alert('Error saving CO GR');
    }
  };

  const resetCo = () => { setCoForm(emptyCoForm()); setEditingCoId(null); setCoBcDetails({}); setCoBcInput(''); setBcError(''); };

  // ---- Barcode helpers (PO + CO) ----
  // Given a details map {code: {pp,pd,cg,sg}} and the full ordered list of
  // scanned barcodes (where the same code can repeat for multiple pieces),
  // returns aggregated totals matching recalcPo()'s schema: discount stays
  // as a %, cgst/sgst in ₹.
  const aggregateBcTotals = (detailsMap, codesList = null) => {
    let gross = 0, discAmt = 0, cgstAmt = 0, sgstAmt = 0;
    // If a codes list is provided, fall back to one occurrence per detail key
    // (back-compat for old callsites). Otherwise use it to know how many
    // pieces each barcode represents.
    const counts = {};
    if (Array.isArray(codesList)) {
      codesList.forEach(c => { counts[c] = (counts[c] || 0) + 1; });
    } else {
      Object.keys(detailsMap || {}).forEach(c => { counts[c] = 1; });
    }
    Object.entries(detailsMap || {}).forEach(([code, det]) => {
      const n = counts[code] || 1;
      const { pp = 0, pd = 0, cg = 0, sg = 0 } = det;
      const taxable = pp - (pp * pd) / 100;
      gross += pp * n;
      discAmt += ((pp * pd) / 100) * n;
      cgstAmt += ((taxable * cg) / 100) * n;
      sgstAmt += ((taxable * sg) / 100) * n;
    });
    const discountPct = gross > 0 ? (discAmt / gross) * 100 : 0;
    return {
      gross: Number(gross.toFixed(2)),
      discount: Number(discountPct.toFixed(4)),
      cgst: Number(cgstAmt.toFixed(2)),
      sgst: Number(sgstAmt.toFixed(2)),
    };
  };

  const addBarcode = async (kind, raw) => {
    const code = (raw || '').trim();
    if (!code) return;
    setBcError('');
    // Same-barcode rescans are valid (multiple pieces share one code) — we
    // append the code again to the returned_barcodes list, which then drives
    // the qty increment on the matching line below.
    // Look up the barcode to verify it exists and auto-fill supplier / ref invoice if blank.
    try {
      const res = await axios.get(`${API}/barcodes/lookup/${encodeURIComponent(code)}`);
      const b = res.data;
      if (!b || !b.code) {
        setStockAlert({ barcode: code, reason: 'Unknown barcode — never received in stock.' });
        return;
      }
      if (b.source === 'carry') {
        setStockAlert({ barcode: code, reason: 'Old carried-forward stock — it has no supplier entry to return against.' });
        return;
      }
      if (b.status === 'sold') {
        setStockAlert({ barcode: code, reason: 'Already sold to a customer — cannot return to supplier.' });
        return;
      }
      if (b.status === 'returned') {
        setStockAlert({ barcode: code, reason: 'Already returned to supplier.' });
        return;
      }
      // ===== Stock-balance guard =====
      // Count how many times this exact code is already pending in the
      // current GR (PO or CO). The backend reports `in_stock_count` — the
      // physical pieces still available to be returned. We refuse the scan
      // when the user has already queued up that many.
      const inStockN = Number(b.in_stock_count || 0);
      const currentList = (kind === 'po'
        ? (poForm.returned_barcodes || [])
        : (coForm.returned_barcodes || []));
      const alreadyScanned = currentList.filter(c => c === code).length;
      if (alreadyScanned + 1 > inStockN) {
        setStockAlert({
          barcode: code,
          reason: `Not enough balance — only ${inStockN} piece(s) of ${code} in stock.`,
        });
        return;
      }
      if (kind === 'po') {
        const detail = {
          item: b.item || '',
          pp: parseFloat(b.purchase_price) || 0,
          pd: parseFloat(b.purchase_discount) || 0,
          cg: parseFloat(b.cgst) || 0,
          sg: parseFloat(b.sgst) || 0,
        };
        const nextDetails = { ...poBcDetails, [code]: detail };
        setPoBcDetails(nextDetails);
        const ppNum = parseFloat(b.purchase_price) || 0;
        const pdNum = parseFloat(b.purchase_discount) || 0;
        const netNum = ppNum - (ppNum * pdNum) / 100;
        const mrpNum = parseFloat(b.selling_price) || 0;
        setPoForm(prev => {
          const newReturnedBarcodes = [...(prev.returned_barcodes || []), code];
          const totals = aggregateBcTotals(nextDetails, newReturnedBarcodes);
          const existing = prev.ref_items || [];
          // Keep separate lines when purchase price / discount / MRP differ —
          // this lets the credit note show each price bucket on its own row.
          const idx = existing.findIndex(r =>
            (r.item || '') === (b.item || '') &&
            (r.brand || '') === (b.brand || '') &&
            Number(r.purchase_price || 0) === ppNum &&
            Number(r.purchase_discount || 0) === pdNum &&
            Number(r.selling_price || r.mrp || 0) === mrpNum
          );
          const ref_items = idx >= 0
            ? existing.map((r, i) => i === idx ? { ...r, qty: (parseFloat(r.qty) || 0) + 1 } : r)
            : [...existing, {
                item: b.item || '', brand: b.brand || '', colour: b.colour || '', fit: b.fit || '',
                qty: 1,
                purchase_price: ppNum,
                purchase_discount: pdNum,
                net_price: Number(netNum.toFixed(2)),
                selling_price: mrpNum,
                mrp: mrpNum,
              }];
          const merged = {
            ...prev,
            supplier: prev.supplier || b.supplier || '',
            ref_invoice: prev.ref_invoice || b.invoice_no || '',
            returned_barcodes: newReturnedBarcodes,
            ref_items,
            ...totals,
          };
          return recalcPo(merged);
        });
        setPoBcInput('');
      } else {
        // === CO GR scan ===
        // Use the same purchase-side numbers that PO GR uses so the credit
        // note reflects what we originally paid the supplier — not the
        // customer-facing sell price. Multiple pieces sharing the same code
        // increase qty on a single line; the form-level totals scale with
        // the number of scanned pieces (counted from returned_barcodes).
        const pp = parseFloat(b.purchase_price) || 0;
        const pd = parseFloat(b.purchase_discount) || 0;
        const cg = parseFloat(b.cgst) || 0;
        const sg = parseFloat(b.sgst) || 0;
        const detail = { item: b.item || '', pp, pd, cg, sg };
        const nextDetails = { ...coBcDetails, [code]: detail };
        setCoBcDetails(nextDetails);
        // Effective per-piece line-rate for the CO GR row = pp net of
        // purchase-discount (which is a percentage just like PO).
        const lineRate = pp - (pp * pd) / 100;
        setCoForm(prev => {
          const newReturnedBarcodes = [...(prev.returned_barcodes || []), code];
          const counts = {};
          newReturnedBarcodes.forEach(c => { counts[c] = (counts[c] || 0) + 1; });
          // Aggregate totals across ALL scanned pieces (multiply each detail
          // by its occurrence count in returned_barcodes).
          let gross = 0, discAmt = 0, cgstAmt = 0, sgstAmt = 0;
          Object.entries(nextDetails).forEach(([c, det]) => {
            const n = counts[c] || 0;
            const tx = det.pp - (det.pp * det.pd) / 100;
            gross += det.pp * n;
            discAmt += ((det.pp * det.pd) / 100) * n;
            cgstAmt += ((tx * det.cg) / 100) * n;
            sgstAmt += ((tx * det.sg) / 100) * n;
          });
          const existing = prev.items || [];
          // Separate lines when purchase price / discount / MRP differ for the
          // same SKU — gives owners a clean per-rate breakdown on the GR.
          const mrpNum = parseFloat(b.selling_price) || 0;
          const idx = existing.findIndex(it =>
            (it.name || '') === (b.item || '') &&
            (it.brand || '') === (b.brand || '') &&
            Number(it.purchase_price || 0) === pp &&
            Number(it.purchase_discount || 0) === pd &&
            Number(it.mrp || it.selling_price || 0) === mrpNum
          );
          let items;
          if (idx >= 0) {
            items = existing.map((it, i) => {
              if (i !== idx) return it;
              const rate = lineRate || it.rate;
              const qty = (it.qty || 0) + 1;
              return { ...it, qty, rate, total: qty * (Number(it.purchase_price) || pp) };
            });
          } else {
            items = [...existing, {
              name: b.item || '',
              brand: b.brand || '',
              fit: b.fit || '',
              colour: b.colour || '',
              description: `${b.brand || ''} ${b.colour || ''} ${b.size || ''}`.trim(),
              qty: 1, rate: lineRate, total: pp,
              purchase_price: pp,
              purchase_discount: pd,
              net_price: Number(lineRate.toFixed(2)),
              selling_price: mrpNum,
              mrp: mrpNum,
            }];
          }
          const total_qty = items.reduce((s, x) => s + (x.qty || 0), 0);
          const final_amount = items.reduce((s, x) => s + (x.total || 0), 0);
          return {
            ...prev,
            supplier: prev.supplier || b.supplier || '',
            // Auto-fill reference challan from the source CO purchase.
            note: prev.note || b.invoice_no || '',
            returned_barcodes: newReturnedBarcodes,
            items, total_qty, final_amount,
            // discount field stores the absolute rupee amount of the
            // purchase-side discount aggregated across all scanned pieces.
            discount: Number(discAmt.toFixed(2)),
            cgst: Number(cgstAmt.toFixed(2)),
            sgst: Number(sgstAmt.toFixed(2)),
            gross: Number(gross.toFixed(2)),
          };
        });
        setCoBcInput('');
      }
    } catch (e) {
      setStockAlert({ barcode: code, reason: 'Lookup failed — barcode not on file.' });
    }
  };

  const removeBarcode = (kind, code) => {
    if (kind === 'po') {
      const det = poBcDetails[code] || null;
      const removedItem = (det && det.item) || null;
      const removedPp = det ? Number(det.pp || 0) : null;
      const removedPd = det ? Number(det.pd || 0) : null;
      setPoForm(prev => {
        // Remove only ONE occurrence of `code` from returned_barcodes; if no
        // more pieces of this code remain, also drop the detail entry.
        const list = prev.returned_barcodes || [];
        const dropIdx = list.indexOf(code);
        const newReturnedBarcodes = dropIdx < 0 ? list : [...list.slice(0, dropIdx), ...list.slice(dropIdx + 1)];
        const stillHas = newReturnedBarcodes.includes(code);
        const nextDetails = { ...poBcDetails };
        if (!stillHas) delete nextDetails[code];
        setPoBcDetails(nextDetails);
        const totals = aggregateBcTotals(nextDetails, newReturnedBarcodes);
        let ref_items = prev.ref_items || [];
        if (removedItem) {
          // Match the exact line that was incremented (same item + pp + pd).
          // Prevents qty going negative on a different price-bucket line.
          let dropped = false;
          ref_items = ref_items
            .map(r => {
              if (dropped) return r;
              const sameItem = (r.item || '') === removedItem;
              const samePp = removedPp === null || Number(r.purchase_price || 0) === removedPp;
              const samePd = removedPd === null || Number(r.purchase_discount || 0) === removedPd;
              if (sameItem && samePp && samePd) {
                dropped = true;
                return { ...r, qty: Math.max(0, (parseFloat(r.qty) || 0) - 1) };
              }
              return r;
            })
            .filter(r => (parseFloat(r.qty) || 0) > 0);
        }
        return recalcPo({
          ...prev,
          returned_barcodes: newReturnedBarcodes,
          ref_items,
          ...totals,
        });
      });
    } else {
      const det = coBcDetails[code] || null;
      const removedItem = (det && det.item) || null;
      const removedPp = det ? Number(det.pp || 0) : null;
      const removedPd = det ? Number(det.pd || 0) : null;
      setCoForm(prev => {
        const list = prev.returned_barcodes || [];
        const dropIdx = list.indexOf(code);
        const newReturnedBarcodes = dropIdx < 0 ? list : [...list.slice(0, dropIdx), ...list.slice(dropIdx + 1)];
        const stillHas = newReturnedBarcodes.includes(code);
        const nextDetails = { ...coBcDetails };
        if (!stillHas) delete nextDetails[code];
        setCoBcDetails(nextDetails);
        const counts = {};
        newReturnedBarcodes.forEach(c => { counts[c] = (counts[c] || 0) + 1; });
        let gross = 0, discAmt = 0, cgstAmt = 0, sgstAmt = 0;
        Object.entries(nextDetails).forEach(([c, det2]) => {
          const n = counts[c] || 0;
          const tx = det2.pp - (det2.pp * det2.pd) / 100;
          gross += det2.pp * n;
          discAmt += ((det2.pp * det2.pd) / 100) * n;
          cgstAmt += ((tx * det2.cg) / 100) * n;
          sgstAmt += ((tx * det2.sg) / 100) * n;
        });
        let items = prev.items || [];
        if (removedItem) {
          let dropped = false;
          items = items
            .map(it => {
              if (dropped) return it;
              const sameItem = (it.name || '') === removedItem;
              const samePp = removedPp === null || Number(it.purchase_price || 0) === removedPp;
              const samePd = removedPd === null || Number(it.purchase_discount || 0) === removedPd;
              if (sameItem && samePp && samePd) {
                dropped = true;
                const newQty = Math.max(0, (it.qty || 0) - 1);
                return { ...it, qty: newQty, total: newQty * (Number(it.purchase_price) || 0) };
              }
              return it;
            })
            .filter(it => (it.qty || 0) > 0);
        }
        const total_qty = items.reduce((s, x) => s + (x.qty || 0), 0);
        const final_amount = items.reduce((s, x) => s + (x.total || 0), 0);
        return {
          ...prev,
          returned_barcodes: newReturnedBarcodes,
          items, total_qty, final_amount,
          discount: Number(discAmt.toFixed(2)),
          cgst: Number(cgstAmt.toFixed(2)),
          sgst: Number(sgstAmt.toFixed(2)),
          gross: Number(gross.toFixed(2)),
        };
      });
    }
  };

  // ---- Reports Actions ----
  const viewEntry = async (entry, kind) => {
    if (kind === 'po') {
      setPoForm({ ...emptyPoForm(), ...entry });
      setEditingPoId(entry.id);
      setActiveTab('po');
      // Rebuild barcode details map from server so subsequent scans/removals
      // continue to accumulate totals correctly.
      const codes = entry.returned_barcodes || [];
      if (codes.length > 0) {
        try {
          const results = await Promise.all(codes.map(c =>
            axios.get(`${API}/barcodes/lookup/${encodeURIComponent(c)}`).then(r => r.data).catch(() => null)
          ));
          const next = {};
          codes.forEach((c, i) => {
            const b = results[i];
            if (b && b.code) {
              next[c] = {
                item: b.item || '',
                pp: parseFloat(b.purchase_price) || 0,
                pd: parseFloat(b.purchase_discount) || 0,
                cg: parseFloat(b.cgst) || 0,
                sg: parseFloat(b.sgst) || 0,
              };
            }
          });
          setPoBcDetails(next);
        } catch { setPoBcDetails({}); }
      } else {
        setPoBcDetails({});
      }
    } else {
      setCoForm({ ...emptyCoForm(), ...entry });
      setEditingCoId(entry.id);
      setActiveTab('co');
      const codes = entry.returned_barcodes || [];
      if (codes.length > 0) {
        try {
          const results = await Promise.all(codes.map(c =>
            axios.get(`${API}/barcodes/lookup/${encodeURIComponent(c)}`).then(r => r.data).catch(() => null)
          ));
          const next = {};
          codes.forEach((c, i) => {
            const b = results[i];
            if (b && b.code) {
              next[c] = {
                item: b.item || '',
                pp: parseFloat(b.purchase_price) || parseFloat(b.selling_price) || 0,
                pd: parseFloat(b.purchase_discount) || 0,
                cg: parseFloat(b.cgst) || 0,
                sg: parseFloat(b.sgst) || 0,
              };
            }
          });
          setCoBcDetails(next);
        } catch { setCoBcDetails({}); }
      } else {
        setCoBcDetails({});
      }
    }
  };

  const pushEntry = async (entry, kind) => {
    // First make sure the latest local edits are saved before pushing.
    try {
      const url = kind === 'po' ? `${API}/standalone-grs/${entry.id}/push` : `${API}/standalone-co-grs/${entry.id}/push`;
      const res = await axios.post(url);
      await loadData();
      setPushPreview({ kind, entry, result: res.data });
    } catch (e) {
      alert('Push failed: ' + (e?.response?.data?.detail || e.message));
    }
  };

  const deleteEntry = async (entry, kind) => {
    if (!window.confirm('Delete this GR entry? This cannot be undone.')) return;
    const url = kind === 'po' ? `${API}/standalone-grs/${entry.id}` : `${API}/standalone-co-grs/${entry.id}`;
    try {
      await axios.delete(url);
      await loadData();
    } catch (e) {
      alert('Error deleting entry');
    }
  };

  // ---- Word/Doc Credit Note Export (delegated to shared util) ----
  const buildCreditNoteHTML = (entry, kind) => {
    const supplier = entry.supplier || '';
    const supplierGst = ((kind === 'co' ? coSuppliers : suppliers).find(s => s.name === supplier) || {}).gst || '';
    const today = new Date().toLocaleDateString('en-IN');
    return buildStyledCreditNoteHTML({ entry, kind, supplier, supplierGst, today, fmtINR });
  };

  const exportCreditNote = (entry, kind) => {
    const html = buildCreditNoteHTML(entry, kind);
    const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
    const docNo = (kind === 'po' ? entry.invoice_no : entry.challan) || 'draft';
    saveAs(blob, `credit_note_${kind.toUpperCase()}_${docNo}.doc`);
  };

  // ---- Filtered PO purchases for Ref Invoice dropdown ----
  const poInvoicesForSupplier = purchases.filter(p => p.supplier === poForm.supplier);
  const coChallansForSupplier = coPurchases.filter(p => p.supplier === coForm.supplier);

  // ---- Render ----
  return (
    <AppWrapper appId="gr-entry" onBack={onBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme}>
      {/* Tabs */}
      <div className={`flex flex-wrap gap-2 mb-6 p-2 rounded-xl ${tabBgClass}`}>
        {tabs.map(t => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-all ${activeTab === t.id ? 'bg-teal-500 text-white' : tabInactive}`}
          >
            <t.icon className="w-4 h-4" /> {t.name}
          </button>
        ))}
      </div>

      {/* === PO GR Entry === */}
      {activeTab === 'po' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className={`text-xl font-semibold ${textClass}`}>PO – Goods Return Entry {editingPoId && <span className="text-sm text-yellow-500 ml-2">(Editing)</span>}</h2>
              <span className={`text-xs px-2 py-1 rounded ${isDarkMode ? 'bg-blue-500/20 text-blue-300' : 'bg-blue-100 text-blue-700'}`} title="Suppliers & Ref Invoices synced from Purchase App">
                Synced with Purchase App ({purchases.length} invoices)
              </span>
            </div>
            <div className="flex gap-2">
              <button
                onClick={loadData}
                className={`px-3 py-2 rounded-lg flex items-center gap-2 ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}
                title="Refresh data from Purchase App"
                data-testid="po-refresh-btn"
              >
                <RefreshCw className="w-4 h-4" /> Refresh
              </button>
              <button
                onClick={() => printGRSlip({ entry: poForm, kind: 'po', supplier: poForm.supplier })}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2"
                data-testid="po-print-btn"
              >
                <Printer className="w-4 h-4" /> Print
              </button>
              <button
                onClick={() => exportCreditNote(poForm, 'po')}
                className="px-4 py-2 bg-gradient-to-r from-indigo-500 to-teal-500 text-white rounded-lg hover:from-indigo-600 hover:to-teal-600 flex items-center gap-2"
                data-testid="po-export-btn"
              >
                <Download className="w-4 h-4" /> Export Credit Note (.doc)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Supplier</label>
              <select
                value={poForm.supplier}
                onChange={(e) => setPoForm(prev => ({ ...prev, supplier: e.target.value, ref_invoice: '' }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              >
                <option value="">Select Supplier</option>
                {suppliers.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>GR Note No</label>
              <input type="text" value={poForm.invoice_no} onChange={(e) => setPoForm(prev => ({ ...prev, invoice_no: e.target.value }))} className={`w-full px-3 py-2 border rounded-lg ${inputClass}`} />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>GR Date</label>
              <input type="date" value={poForm.invoice_date} onChange={(e) => setPoForm(prev => ({ ...prev, invoice_date: e.target.value }))} className={`w-full px-3 py-2 border rounded-lg ${inputClass}`} />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Ref Invoice</label>
              <select
                value={poForm.ref_invoice}
                onChange={(e) => setPoForm(prev => ({ ...prev, ref_invoice: e.target.value }))}
                disabled={!poForm.supplier}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass} ${!poForm.supplier ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                <option value="">{poForm.supplier ? 'Select Invoice' : 'Select supplier first'}</option>
                {poInvoicesForSupplier.map(p => (
                  <option key={p.id} value={p.invoice_no}>
                    {p.invoice_no} ({p.invoice_date}) — ₹{(p.net || 0).toFixed(2)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Entry Mode Selector */}
          <div className={`mb-4 p-3 rounded-lg border ${isDarkMode ? 'border-slate-700 bg-slate-700/30' : 'border-gray-200 bg-gray-50'}`}>
            <label className={`block text-sm font-medium mb-2 ${textClass}`}>Entry Mode</label>
            <div className="flex flex-wrap gap-3" data-testid="po-entry-mode">
              {[
                { v: 'manual', label: 'Non-barcode (Manual)' },
                { v: 'barcode', label: 'Barcode (Scan / Type)' },
              ].map(opt => (
                <label key={opt.v} className={`flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer border ${poForm.entry_mode === opt.v ? 'bg-teal-500 text-white border-transparent' : `${isDarkMode ? 'bg-slate-700 border-slate-600 text-slate-200' : 'bg-white border-gray-300 text-gray-700'}`}`}>
                  <input
                    type="radio"
                    name="po-mode"
                    className="hidden"
                    checked={poForm.entry_mode === opt.v}
                    onChange={() => setPoForm(prev => ({ ...prev, entry_mode: opt.v }))}
                    data-testid={`po-mode-${opt.v}`}
                  />
                  {opt.label}
                </label>
              ))}
            </div>

            {poForm.entry_mode === 'barcode' && (
              <div className="mt-3">
                <div className="flex flex-wrap gap-2 mb-2">
                  <div className={`flex items-center gap-2 flex-1 min-w-[280px] px-3 py-2 rounded-lg border ${inputClass}`}>
                    <BarcodeIcon className={`w-4 h-4 ${labelClass}`} />
                    <input
                      ref={poBcRef}
                      type="text"
                      value={poBcInput}
                      onChange={(e) => setPoBcInput(e.target.value)}
                      onKeyPress={(e) => { if (e.key === 'Enter') { e.preventDefault(); addBarcode('po', poBcInput); } }}
                      placeholder="Scan or type barcode and press Enter"
                      className={`flex-1 bg-transparent focus:outline-none ${textClass}`}
                      data-testid="po-barcode-input"
                      autoFocus
                    />
                  </div>
                  <button
                    onClick={() => addBarcode('po', poBcInput)}
                    className="px-4 py-2 bg-teal-500 text-white rounded-lg hover:bg-teal-600 flex items-center gap-2"
                    data-testid="po-barcode-add-btn"
                  >
                    <Plus className="w-4 h-4" /> Add
                  </button>
                </div>
                {bcError && <p className="text-xs text-rose-500 mb-2">{bcError}</p>}
                <div className="flex flex-wrap gap-2">
                  {(poForm.returned_barcodes || []).length === 0 ? (
                    <span className={`text-xs ${labelClass}`}>No barcodes scanned yet</span>
                  ) : (poForm.returned_barcodes || []).map((code) => (
                    <span key={code} className={`inline-flex items-center gap-2 px-2 py-1 rounded-md text-xs font-mono ${isDarkMode ? 'bg-slate-600 text-slate-100' : 'bg-white border border-gray-300 text-gray-800'}`} data-testid={`po-bc-chip-${code}`}>
                      {code}
                      <button onClick={() => removeBarcode('po', code)} className="hover:text-rose-500">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-7 gap-4 mb-4">
            {[
              ['Gross (₹)', 'gross', 'number'],
              ['Discount %', 'discount', 'number'],
              ['CGST (₹)', 'cgst', 'number'],
              ['SGST (₹)', 'sgst', 'number'],
            ].map(([label, key]) => (
              <div key={key}>
                <label className={`block text-sm mb-1 ${labelClass}`}>{label}</label>
                <input
                  type="number"
                  value={poForm[key]}
                  onChange={(e) => setPoForm(prev => ({ ...prev, [key]: parseFloat(e.target.value) || 0 }))}
                  onBlur={() => setPoForm(prev => recalcPo(prev))}
                  step="0.01"
                  className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
                />
              </div>
            ))}
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>GST Amount (₹)</label>
              <input type="number" value={poForm.gst_amount.toFixed(2)} readOnly className={`w-full px-3 py-2 border rounded-lg ${isDarkMode ? 'bg-slate-600 border-slate-600 text-slate-300' : 'bg-gray-100 border-gray-300 text-gray-600'}`} />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Round Off (₹)</label>
              <input
                type="number"
                step="0.01"
                value={poForm.round_off}
                onChange={(e) => setPoForm(prev => ({ ...prev, round_off: parseFloat(e.target.value) || 0 }))}
                onBlur={() => setPoForm(prev => recalcPo(prev))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Net (₹)</label>
              <input type="number" value={poForm.net.toFixed(2)} readOnly className={`w-full px-3 py-2 border rounded-lg font-bold ${isDarkMode ? 'bg-slate-600 border-slate-600 text-red-400' : 'bg-red-50 border-red-300 text-red-600'}`} />
            </div>
          </div>

          {/* Reference Items */}
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <label className={`text-sm ${labelClass}`}>Reference Items</label>
              <button onClick={addPoRefItem} className="text-teal-400 hover:text-teal-300 text-sm flex items-center gap-1">
                <Plus className="w-4 h-4" /> Add Item
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className={`border-b ${tableHeaderClass}`}>
                    <th className="text-left py-1 px-2">Item</th>
                    <th className="text-right py-1 px-2 w-20">Qty</th>
                    <th className="text-right py-1 px-2 w-28">Purchase Price (₹)</th>
                    <th className="text-right py-1 px-2 w-20">Disc %</th>
                    <th className="text-right py-1 px-2 w-28">Net Price (₹)</th>
                    <th className="text-right py-1 px-2 w-24">MRP (₹)</th>
                    <th className="w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {poForm.ref_items.map((ri, idx) => (
                    <tr key={idx} className={`border-b ${tableRowClass}`} data-testid={`po-refitem-row-${idx}`}>
                      <td className="py-1 px-2">
                        <select value={ri.item || ''} onChange={(e) => updatePoRefItem(idx, 'item', e.target.value)} className={`w-full px-2 py-1 border rounded ${inputClass}`}>
                          <option value="">Select Item</option>
                          {items.map(it => <option key={it.id} value={it.name}>{it.name}</option>)}
                        </select>
                      </td>
                      <td className="py-1 px-2">
                        <input type="number" value={ri.qty || 0} onChange={(e) => updatePoRefItem(idx, 'qty', e.target.value)} className={`w-full px-2 py-1 border rounded text-right ${inputClass}`} />
                      </td>
                      <td className="py-1 px-2">
                        <input type="number" step="0.01" value={ri.purchase_price || 0} onChange={(e) => updatePoRefItem(idx, 'purchase_price', e.target.value)} className={`w-full px-2 py-1 border rounded text-right ${inputClass}`} data-testid={`po-refitem-pp-${idx}`} />
                      </td>
                      <td className="py-1 px-2">
                        <input type="number" step="0.01" value={ri.purchase_discount || 0} onChange={(e) => updatePoRefItem(idx, 'purchase_discount', e.target.value)} className={`w-full px-2 py-1 border rounded text-right ${inputClass}`} data-testid={`po-refitem-pd-${idx}`} />
                      </td>
                      <td className="py-1 px-2">
                        <input type="number" step="0.01" value={ri.net_price || 0} onChange={(e) => updatePoRefItem(idx, 'net_price', e.target.value)} className={`w-full px-2 py-1 border rounded text-right ${inputClass}`} data-testid={`po-refitem-net-${idx}`} />
                      </td>
                      <td className="py-1 px-2">
                        <input type="number" step="0.01" value={ri.mrp || ri.selling_price || 0} onChange={(e) => updatePoRefItem(idx, 'mrp', e.target.value)} className={`w-full px-2 py-1 border rounded text-right ${inputClass}`} data-testid={`po-refitem-mrp-${idx}`} />
                      </td>
                      <td className="py-1 px-2">
                        <button onClick={() => removePoRefItem(idx)} className="p-1 text-red-400 hover:bg-red-500/20 rounded"><X className="w-4 h-4" /></button>
                      </td>
                    </tr>
                  ))}
                  {poForm.ref_items.length === 0 && (
                    <tr><td colSpan="7" className={`py-3 text-center ${labelClass}`}>No items added</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex gap-2">
            <button onClick={savePoGR} className="px-6 py-2 bg-teal-500 text-white rounded-lg hover:bg-teal-600 flex items-center gap-2">
              <Save className="w-4 h-4" /> {editingPoId ? 'Update' : 'Save'} GR
            </button>
            <button onClick={resetPo} className={`px-6 py-2 rounded-lg ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}>Reset</button>
          </div>
        </div>
      )}

      {/* === CO GR Entry === */}
      {activeTab === 'co' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className={`text-xl font-semibold ${textClass}`}>CO – Goods Return Entry {editingCoId && <span className="text-sm text-yellow-500 ml-2">(Editing)</span>}</h2>
              <span className={`text-xs px-2 py-1 rounded ${isDarkMode ? 'bg-green-500/20 text-green-300' : 'bg-green-100 text-green-700'}`} title="Suppliers & Ref Challans synced from CO Purchase App">
                Synced with CO Purchase App ({coPurchases.length} challans)
              </span>
            </div>
            <div className="flex gap-2">
              <button
                onClick={loadData}
                className={`px-3 py-2 rounded-lg flex items-center gap-2 ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}
                title="Refresh data from CO Purchase App"
                data-testid="co-refresh-btn"
              >
                <RefreshCw className="w-4 h-4" /> Refresh
              </button>
              <button
                onClick={() => printGRSlip({ entry: coForm, kind: 'co', supplier: coForm.supplier })}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2"
                data-testid="co-print-btn"
              >
                <Printer className="w-4 h-4" /> Print
              </button>
              <button
                onClick={() => exportCreditNote(coForm, 'co')}
                className="px-4 py-2 bg-gradient-to-r from-indigo-500 to-teal-500 text-white rounded-lg hover:from-indigo-600 hover:to-teal-600 flex items-center gap-2"
                data-testid="co-export-btn"
              >
                <Download className="w-4 h-4" /> Export Credit Note (.doc)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Supplier</label>
              <select
                value={coForm.supplier}
                onChange={(e) => setCoForm(prev => ({ ...prev, supplier: e.target.value, note: '' }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
                data-testid="co-supplier-select"
              >
                <option value="">Select Supplier</option>
                {coSuppliers.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                {/* When a scan auto-fills a supplier that isn't in /api/suppliers
                    (the CO purchase introduced a new supplier name), inject a
                    one-off option so the select displays it visually. */}
                {coForm.supplier && !coSuppliers.some(s => s.name === coForm.supplier) && (
                  <option key="__autofill__" value={coForm.supplier}>{coForm.supplier} (from scan)</option>
                )}
              </select>
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>GR Challan No</label>
              <input type="text" value={coForm.challan} onChange={(e) => setCoForm(prev => ({ ...prev, challan: e.target.value }))} className={`w-full px-3 py-2 border rounded-lg ${inputClass}`} />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Date</label>
              <input type="date" value={coForm.date} onChange={(e) => setCoForm(prev => ({ ...prev, date: e.target.value }))} className={`w-full px-3 py-2 border rounded-lg ${inputClass}`} />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Reference Challan</label>
              <select
                value={coForm.note}
                onChange={(e) => setCoForm(prev => ({ ...prev, note: e.target.value }))}
                disabled={!coForm.supplier}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass} ${!coForm.supplier ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                <option value="">{coForm.supplier ? 'Select Challan' : 'Select supplier first'}</option>
                {coChallansForSupplier.map(p => (
                  <option key={p.id} value={p.challan}>{p.challan} - {p.supplier}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Entry Mode Selector */}
          <div className={`mb-4 p-3 rounded-lg border ${isDarkMode ? 'border-slate-700 bg-slate-700/30' : 'border-gray-200 bg-gray-50'}`}>
            <label className={`block text-sm font-medium mb-2 ${textClass}`}>Entry Mode</label>
            <div className="flex flex-wrap gap-3" data-testid="co-entry-mode">
              {[
                { v: 'manual', label: 'Non-barcode (Manual)' },
                { v: 'barcode', label: 'Barcode (Scan / Type)' },
              ].map(opt => (
                <label key={opt.v} className={`flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer border ${coForm.entry_mode === opt.v ? 'bg-teal-500 text-white border-transparent' : `${isDarkMode ? 'bg-slate-700 border-slate-600 text-slate-200' : 'bg-white border-gray-300 text-gray-700'}`}`}>
                  <input
                    type="radio"
                    name="co-mode"
                    className="hidden"
                    checked={coForm.entry_mode === opt.v}
                    onChange={() => setCoForm(prev => ({ ...prev, entry_mode: opt.v }))}
                    data-testid={`co-mode-${opt.v}`}
                  />
                  {opt.label}
                </label>
              ))}
            </div>

            {coForm.entry_mode === 'barcode' && (
              <div className="mt-3">
                <div className="flex flex-wrap gap-2 mb-2">
                  <div className={`flex items-center gap-2 flex-1 min-w-[280px] px-3 py-2 rounded-lg border ${inputClass}`}>
                    <BarcodeIcon className={`w-4 h-4 ${labelClass}`} />
                    <input
                      ref={coBcRef}
                      type="text"
                      value={coBcInput}
                      onChange={(e) => setCoBcInput(e.target.value)}
                      onKeyPress={(e) => { if (e.key === 'Enter') { e.preventDefault(); addBarcode('co', coBcInput); } }}
                      placeholder="Scan or type barcode and press Enter"
                      className={`flex-1 bg-transparent focus:outline-none ${textClass}`}
                      data-testid="co-barcode-input"
                      autoFocus
                    />
                  </div>
                  <button
                    onClick={() => addBarcode('co', coBcInput)}
                    className="px-4 py-2 bg-teal-500 text-white rounded-lg hover:bg-teal-600 flex items-center gap-2"
                    data-testid="co-barcode-add-btn"
                  >
                    <Plus className="w-4 h-4" /> Add
                  </button>
                </div>
                {bcError && <p className="text-xs text-rose-500 mb-2">{bcError}</p>}
                <div className="flex flex-wrap gap-2">
                  {(coForm.returned_barcodes || []).length === 0 ? (
                    <span className={`text-xs ${labelClass}`}>No barcodes scanned yet</span>
                  ) : (coForm.returned_barcodes || []).map((code) => (
                    <span key={code} className={`inline-flex items-center gap-2 px-2 py-1 rounded-md text-xs font-mono ${isDarkMode ? 'bg-slate-600 text-slate-100' : 'bg-white border border-gray-300 text-gray-800'}`} data-testid={`co-bc-chip-${code}`}>
                      {code}
                      <button onClick={() => removeBarcode('co', code)} className="hover:text-rose-500">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Items */}
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <label className={`text-sm ${labelClass}`}>Items</label>
              <button onClick={addCoItem} className="text-teal-400 hover:text-teal-300 text-sm flex items-center gap-1">
                <Plus className="w-4 h-4" /> Add Item
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className={`border-b ${tableHeaderClass}`}>
                    <th className="text-left py-1 px-2">Name</th>
                    <th className="text-left py-1 px-2">Description</th>
                    <th className="text-right py-1 px-2 w-20">Qty</th>
                    <th className="text-right py-1 px-2 w-28">Purchase Price (₹)</th>
                    <th className="text-right py-1 px-2 w-20">Disc %</th>
                    <th className="text-right py-1 px-2 w-28">Net Price (₹)</th>
                    <th className="text-right py-1 px-2 w-24">MRP (₹)</th>
                    <th className="text-right py-1 px-2 w-28">Total</th>
                    <th className="w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {coForm.items.map((it, idx) => (
                    <tr key={idx} className={`border-b ${tableRowClass}`} data-testid={`co-item-row-${idx}`}>
                      <td className="py-1 px-2">
                        <input type="text" value={it.name} onChange={(e) => updateCoItem(idx, 'name', e.target.value)} className={`w-full px-2 py-1 border rounded ${inputClass}`} />
                      </td>
                      <td className="py-1 px-2">
                        <input type="text" value={it.description} onChange={(e) => updateCoItem(idx, 'description', e.target.value)} className={`w-full px-2 py-1 border rounded ${inputClass}`} />
                      </td>
                      <td className="py-1 px-2">
                        <input type="number" value={it.qty} onChange={(e) => updateCoItem(idx, 'qty', e.target.value)} className={`w-full px-2 py-1 border rounded text-right ${inputClass}`} />
                      </td>
                      <td className="py-1 px-2">
                        <input type="number" step="0.01" value={it.purchase_price || 0} onChange={(e) => updateCoItem(idx, 'purchase_price', e.target.value)} className={`w-full px-2 py-1 border rounded text-right ${inputClass}`} data-testid={`co-item-pp-${idx}`} />
                      </td>
                      <td className="py-1 px-2">
                        <input type="number" step="0.01" value={it.purchase_discount || 0} onChange={(e) => updateCoItem(idx, 'purchase_discount', e.target.value)} className={`w-full px-2 py-1 border rounded text-right ${inputClass}`} data-testid={`co-item-pd-${idx}`} />
                      </td>
                      <td className="py-1 px-2">
                        <input type="number" step="0.01" value={it.net_price || it.rate || 0} onChange={(e) => updateCoItem(idx, 'net_price', e.target.value)} className={`w-full px-2 py-1 border rounded text-right ${inputClass}`} data-testid={`co-item-net-${idx}`} />
                      </td>
                      <td className="py-1 px-2">
                        <input type="number" step="0.01" value={it.mrp || it.selling_price || 0} onChange={(e) => updateCoItem(idx, 'mrp', e.target.value)} className={`w-full px-2 py-1 border rounded text-right ${inputClass}`} data-testid={`co-item-mrp-${idx}`} />
                      </td>
                      <td className={`text-right py-1 px-2 font-medium ${textClass}`}>{fmtINR(it.total)}</td>
                      <td className="py-1 px-2">
                        <button onClick={() => removeCoItem(idx)} className="p-1 text-red-400 hover:bg-red-500/20 rounded"><X className="w-4 h-4" /></button>
                      </td>
                    </tr>
                  ))}
                  {coForm.items.length === 0 && (
                    <tr><td colSpan="9" className={`py-3 text-center ${labelClass}`}>No items added</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Total Qty</label>
              <input type="number" value={coForm.total_qty} readOnly className={`w-full px-3 py-2 border rounded-lg ${isDarkMode ? 'bg-slate-600 border-slate-600 text-slate-300' : 'bg-gray-100 border-gray-300 text-gray-600'}`} />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Purchase Amount</label>
              <input type="number" value={coForm.final_amount.toFixed(2)} readOnly className={`w-full px-3 py-2 border rounded-lg ${isDarkMode ? 'bg-slate-600 border-slate-600 text-slate-300' : 'bg-gray-100 border-gray-300 text-gray-600'}`} />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Discount (₹)</label>
              <input type="number" value={coForm.discount} onChange={(e) => setCoForm(prev => ({ ...prev, discount: parseFloat(e.target.value) || 0 }))} className={`w-full px-3 py-2 border rounded-lg ${inputClass}`} />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Final Amount (₹)</label>
              <input type="number" value={(coForm.final_amount - coForm.discount).toFixed(2)} readOnly className={`w-full px-3 py-2 border rounded-lg font-bold ${isDarkMode ? 'bg-slate-600 border-slate-600 text-red-400' : 'bg-red-50 border-red-300 text-red-600'}`} />
            </div>
          </div>

          <div className="flex gap-2">
            <button onClick={saveCoGR} className="px-6 py-2 bg-teal-500 text-white rounded-lg hover:bg-teal-600 flex items-center gap-2">
              <Save className="w-4 h-4" /> {editingCoId ? 'Update' : 'Save'} GR
            </button>
            <button onClick={resetCo} className={`px-6 py-2 rounded-lg ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}>Reset</button>
          </div>
        </div>
      )}

      {/* === Reports === */}
      {activeTab === 'reports' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
            <h2 className={`text-xl font-semibold ${textClass}`}>GR Reports</h2>
            <div className={`inline-flex rounded-lg p-1 ${isDarkMode ? 'bg-slate-700/50' : 'bg-gray-100'}`}>
              <button
                onClick={() => setReportView('po')}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${reportView === 'po' ? 'bg-teal-500 text-white' : tabInactive}`}
              >
                PO Goods Return ({poGrs.length})
              </button>
              <button
                onClick={() => setReportView('co')}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${reportView === 'co' ? 'bg-teal-500 text-white' : tabInactive}`}
              >
                CO Goods Return ({coGrs.length})
              </button>
            </div>
          </div>

          {/* Search and Date Filters */}
          <div className="mb-4 flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2 flex-1 max-w-md">
              <Search className={`w-4 h-4 ${labelClass}`} />
              <input
                type="text"
                placeholder={reportView === 'po' ? 'Search supplier / GR note no.' : 'Search supplier / challan no.'}
                value={reportView === 'po' ? searchPo : searchCo}
                onChange={(e) => (reportView === 'po' ? setSearchPo(e.target.value) : setSearchCo(e.target.value))}
                className={`flex-1 px-3 py-2 border rounded-lg text-sm ${inputClass}`}
              />
            </div>
            <div className="flex items-center gap-2">
              <label className={`text-sm ${labelClass}`}>From:</label>
              <input
                type="date"
                value={dateFilter.from}
                onChange={(e) => setDateFilter(prev => ({ ...prev, from: e.target.value }))}
                className={`px-3 py-2 border rounded-lg text-sm ${inputClass}`}
              />
            </div>
            <div className="flex items-center gap-2">
              <label className={`text-sm ${labelClass}`}>To:</label>
              <input
                type="date"
                value={dateFilter.to}
                onChange={(e) => setDateFilter(prev => ({ ...prev, to: e.target.value }))}
                className={`px-3 py-2 border rounded-lg text-sm ${inputClass}`}
              />
            </div>
            {(dateFilter.from || dateFilter.to) && (
              <button
                onClick={() => setDateFilter({ from: '', to: '' })}
                className={`px-3 py-2 rounded-lg text-sm ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}
              >
                Clear
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            {reportView === 'po' ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className={`border-b ${tableHeaderClass}`}>
                    <th className="text-left py-2 px-2">GR Date</th>
                    <th className="text-left py-2 px-2">Supplier</th>
                    <th className="text-left py-2 px-2">GR Note No</th>
                    <th className="text-left py-2 px-2">Ref Invoice</th>
                    <th className="text-right py-2 px-2">Gross</th>
                    <th className="text-right py-2 px-2">GST</th>
                    <th className="text-right py-2 px-2">Net Credit</th>
                    <th className="text-center py-2 px-2">Status</th>
                    <th className="text-center py-2 px-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {poGrs
                    .filter(e => {
                      // Search filter
                      const s = searchPo.toLowerCase().trim();
                      if (s && !(e.supplier || '').toLowerCase().includes(s) && !(e.invoice_no || '').toLowerCase().includes(s)) {
                        return false;
                      }
                      // Date filter
                      if (dateFilter.from && (e.invoice_date || '') < dateFilter.from) return false;
                      if (dateFilter.to && (e.invoice_date || '') > dateFilter.to) return false;
                      return true;
                    })
                    .map(e => (
                      <tr key={e.id} className={`border-b ${tableRowClass} ${e.pushed ? (isDarkMode ? 'bg-green-500/10' : 'bg-green-50') : ''}`} data-testid={`po-row-${e.id}`}>
                        <td className={`py-2 px-2 ${e.pushed ? 'text-green-500' : textClass}`}>{e.invoice_date || '-'}</td>
                        <td className={`py-2 px-2 ${e.pushed ? 'text-green-500' : textClass}`}>{e.supplier}</td>
                        <td className={`py-2 px-2 ${e.pushed ? 'text-green-500' : textClass}`}>{e.invoice_no}</td>
                        <td className={`py-2 px-2 ${e.pushed ? 'text-green-500' : textClass}`}>{e.ref_invoice || '-'}</td>
                        <td className={`text-right py-2 px-2 ${e.pushed ? 'text-green-500' : textClass}`}>{fmtINR(e.gross)}</td>
                        <td className={`text-right py-2 px-2 ${e.pushed ? 'text-green-500' : textClass}`}>{fmtINR(e.gst_amount)}</td>
                        <td className={`text-right py-2 px-2 font-bold ${e.pushed ? 'text-green-500' : textClass}`}>{fmtINR(e.net)}</td>
                        <td className="text-center py-2 px-2">
                          <span className={`px-2 py-1 rounded text-xs font-medium ${e.pushed ? 'bg-green-500/20 text-green-400' : 'bg-yellow-500/20 text-yellow-500'}`}>
                            {e.pushed ? `Pushed${(e.returned_barcodes || []).length ? ` · ${(e.returned_barcodes || []).length} BC` : ''}` : 'Pending'}
                          </span>
                        </td>
                        <td className="text-center py-2 px-2">
                          <div className="flex items-center justify-center gap-1">
                            <button onClick={() => viewEntry(e, 'po')} className="px-2 py-1 bg-blue-500/20 text-blue-400 rounded hover:bg-blue-500/30 flex items-center gap-1 text-xs font-medium" title="View / Edit"><Eye className="w-3 h-3" /> View</button>
                            <button onClick={() => printGRSlip({ entry: e, kind: 'po', supplier: e.supplier })} data-testid={`po-print-row-${e.id}`} className="px-2 py-1 bg-indigo-500/20 text-indigo-400 rounded hover:bg-indigo-500/30 flex items-center gap-1 text-xs font-medium" title="Print GR slip"><Printer className="w-3 h-3" /> Print</button>
                            <button onClick={() => pushEntry(e, 'po')} data-testid={`po-push-btn-${e.id}`} className={`px-2 py-1 rounded flex items-center gap-1 text-xs font-medium ${e.pushed ? 'bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30' : 'bg-teal-500/20 text-teal-400 hover:bg-teal-500/30'}`} title={e.pushed ? 'Re-push (update Purchase entry)' : 'Push to Purchase App'}>
                              <Send className="w-3 h-3" /> {e.pushed ? 'Re-push' : 'Push'}
                            </button>
                            <button onClick={() => deleteEntry(e, 'po')} className="px-2 py-1 bg-red-500/20 text-red-400 rounded hover:bg-red-500/30 flex items-center gap-1 text-xs font-medium" title="Delete"><Trash2 className="w-3 h-3" /> Del</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  {poGrs.length === 0 && (
                    <tr><td colSpan="9" className={`py-6 text-center ${labelClass}`}>No PO goods return entries yet.</td></tr>
                  )}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className={`border-b ${tableHeaderClass}`}>
                    <th className="text-left py-2 px-2">Date</th>
                    <th className="text-left py-2 px-2">Supplier</th>
                    <th className="text-left py-2 px-2">Challan</th>
                    <th className="text-left py-2 px-2">Ref Challan</th>
                    <th className="text-right py-2 px-2">Qty</th>
                    <th className="text-right py-2 px-2">Purchase Amount</th>
                    <th className="text-right py-2 px-2">Final Amount</th>
                    <th className="text-center py-2 px-2">Status</th>
                    <th className="text-center py-2 px-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {coGrs
                    .filter(e => {
                      // Search filter
                      const s = searchCo.toLowerCase().trim();
                      if (s && !(e.supplier || '').toLowerCase().includes(s) && !(e.challan || '').toLowerCase().includes(s)) {
                        return false;
                      }
                      // Date filter
                      if (dateFilter.from && (e.date || '') < dateFilter.from) return false;
                      if (dateFilter.to && (e.date || '') > dateFilter.to) return false;
                      return true;
                    })
                    .map(e => {
                      const netCredit = (e.final_amount || 0) - (e.discount || 0);
                      return (
                        <tr key={e.id} className={`border-b ${tableRowClass} ${e.pushed ? (isDarkMode ? 'bg-green-500/10' : 'bg-green-50') : ''}`} data-testid={`co-row-${e.id}`}>
                          <td className={`py-2 px-2 ${e.pushed ? 'text-green-500' : textClass}`}>{e.date || '-'}</td>
                          <td className={`py-2 px-2 ${e.pushed ? 'text-green-500' : textClass}`}>{e.supplier}</td>
                          <td className={`py-2 px-2 ${e.pushed ? 'text-green-500' : textClass}`}>{e.challan}</td>
                          <td className={`py-2 px-2 ${e.pushed ? 'text-green-500' : textClass}`}>{e.note || '-'}</td>
                          <td className={`text-right py-2 px-2 ${e.pushed ? 'text-green-500' : textClass}`}>{e.total_qty || 0}</td>
                          <td className={`text-right py-2 px-2 ${e.pushed ? 'text-green-500' : textClass}`}>{fmtINR(e.final_amount)}</td>
                          <td className={`text-right py-2 px-2 font-bold ${e.pushed ? 'text-green-500' : textClass}`}>{fmtINR(netCredit)}</td>
                          <td className="text-center py-2 px-2">
                            <span className={`px-2 py-1 rounded text-xs font-medium ${e.pushed ? 'bg-green-500/20 text-green-400' : 'bg-yellow-500/20 text-yellow-500'}`}>
                              {e.pushed ? `Pushed${(e.returned_barcodes || []).length ? ` · ${(e.returned_barcodes || []).length} BC` : ''}` : 'Pending'}
                            </span>
                          </td>
                          <td className="text-center py-2 px-2">
                            <div className="flex items-center justify-center gap-1">
                              <button onClick={() => viewEntry(e, 'co')} className="px-2 py-1 bg-blue-500/20 text-blue-400 rounded hover:bg-blue-500/30 flex items-center gap-1 text-xs font-medium" title="View / Edit"><Eye className="w-3 h-3" /> View</button>
                              <button onClick={() => printGRSlip({ entry: e, kind: 'co', supplier: e.supplier })} data-testid={`co-print-row-${e.id}`} className="px-2 py-1 bg-indigo-500/20 text-indigo-400 rounded hover:bg-indigo-500/30 flex items-center gap-1 text-xs font-medium" title="Print GR slip"><Printer className="w-3 h-3" /> Print</button>
                              <button onClick={() => pushEntry(e, 'co')} data-testid={`co-push-btn-${e.id}`} className={`px-2 py-1 rounded flex items-center gap-1 text-xs font-medium ${e.pushed ? 'bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30' : 'bg-teal-500/20 text-teal-400 hover:bg-teal-500/30'}`} title={e.pushed ? 'Re-push (update CO Purchase entry)' : 'Push to CO Purchase App'}>
                                <Send className="w-3 h-3" /> {e.pushed ? 'Re-push' : 'Push'}
                              </button>
                              <button onClick={() => deleteEntry(e, 'co')} className="px-2 py-1 bg-red-500/20 text-red-400 rounded hover:bg-red-500/30 flex items-center gap-1 text-xs font-medium" title="Delete"><Trash2 className="w-3 h-3" /> Del</button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  {coGrs.length === 0 && (
                    <tr><td colSpan="9" className={`py-6 text-center ${labelClass}`}>No CO goods return entries yet.</td></tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* === Push Preview Modal === */}
      {pushPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60" data-testid="push-preview-modal">
          <div className={`w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl border ${cardClass}`}>
            <div className={`sticky top-0 flex items-center justify-between px-6 py-4 border-b ${isDarkMode ? 'border-slate-700 bg-slate-800' : 'border-gray-200 bg-white'}`}>
              <h3 className={`text-lg font-semibold ${textClass} flex items-center gap-2`}>
                <Send className="w-5 h-5 text-emerald-500" />
                Pushed to {pushPreview.kind === 'po' ? 'Purchase App' : 'CO Purchase App'} — Goods Return
              </h3>
              <button onClick={() => setPushPreview(null)} className={`p-1 rounded-lg ${isDarkMode ? 'hover:bg-slate-700' : 'hover:bg-gray-100'}`} data-testid="push-preview-close">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-3 text-sm">
              <div className={`px-3 py-2 rounded-lg ${isDarkMode ? 'bg-emerald-900/30 border border-emerald-700 text-emerald-300' : 'bg-emerald-50 border border-emerald-200 text-emerald-800'}`}>
                ✓ Saved as a Goods Return inside the {pushPreview.kind === 'po' ? 'Purchase App' : 'CO Purchase App'}.
                {pushPreview.result?.barcodes_adjusted > 0 && ` ${pushPreview.result.barcodes_adjusted} barcode(s) marked as returned (removed from stock).`}
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {pushPreview.kind === 'po' ? (
                  <>
                    <div><div className={`text-xs ${labelClass}`}>Supplier</div><div className={textClass}>{pushPreview.entry.supplier || '-'}</div></div>
                    <div><div className={`text-xs ${labelClass}`}>GR Note No</div><div className={textClass}>{pushPreview.entry.invoice_no || '-'}</div></div>
                    <div><div className={`text-xs ${labelClass}`}>GR Date</div><div className={textClass}>{pushPreview.entry.invoice_date || '-'}</div></div>
                    <div><div className={`text-xs ${labelClass}`}>Ref Invoice</div><div className={textClass}>{pushPreview.entry.ref_invoice || '-'}</div></div>
                    <div><div className={`text-xs ${labelClass}`}>Gross</div><div className={textClass}>{fmtINR(pushPreview.entry.gross)}</div></div>
                    <div><div className={`text-xs ${labelClass}`}>GST</div><div className={textClass}>{fmtINR(pushPreview.entry.gst_amount)}</div></div>
                    <div><div className={`text-xs ${labelClass}`}>Net Credit</div><div className={`font-bold ${textClass}`}>{fmtINR(pushPreview.entry.net)}</div></div>
                  </>
                ) : (
                  <>
                    <div><div className={`text-xs ${labelClass}`}>Supplier</div><div className={textClass}>{pushPreview.entry.supplier || '-'}</div></div>
                    <div><div className={`text-xs ${labelClass}`}>GR Challan</div><div className={textClass}>{pushPreview.entry.challan || '-'}</div></div>
                    <div><div className={`text-xs ${labelClass}`}>Date</div><div className={textClass}>{pushPreview.entry.date || '-'}</div></div>
                    <div><div className={`text-xs ${labelClass}`}>Ref Challan</div><div className={textClass}>{pushPreview.entry.note || '-'}</div></div>
                    <div><div className={`text-xs ${labelClass}`}>Total Qty</div><div className={textClass}>{pushPreview.entry.total_qty || 0}</div></div>
                    <div><div className={`text-xs ${labelClass}`}>Amount</div><div className={textClass}>{fmtINR(pushPreview.entry.final_amount)}</div></div>
                    <div><div className={`text-xs ${labelClass}`}>Discount</div><div className={textClass}>{fmtINR(pushPreview.entry.discount)}</div></div>
                  </>
                )}
              </div>

              {pushPreview.kind === 'po' && (pushPreview.entry.ref_items || []).length > 0 && (
                <div>
                  <div className={`text-xs font-semibold mb-1 ${labelClass}`}>Reference Items</div>
                  <ul className={`list-disc pl-5 ${textClass}`}>
                    {(pushPreview.entry.ref_items || []).map((r, i) => (
                      <li key={i}>{r.item} — Qty {r.qty}</li>
                    ))}
                  </ul>
                </div>
              )}
              {pushPreview.kind === 'co' && (pushPreview.entry.items || []).length > 0 && (
                <div>
                  <div className={`text-xs font-semibold mb-1 ${labelClass}`}>Items</div>
                  <ul className={`list-disc pl-5 ${textClass}`}>
                    {(pushPreview.entry.items || []).map((it, i) => (
                      <li key={i}>{it.name} {it.description ? `(${it.description})` : ''} — Qty {it.qty} @ {fmtINR(it.rate)} = {fmtINR(it.total)}</li>
                    ))}
                  </ul>
                </div>
              )}

              {(pushPreview.entry.returned_barcodes || []).length > 0 && (
                <div>
                  <div className={`text-xs font-semibold mb-1 ${labelClass}`}>Scanned Barcodes (marked Returned in stock)</div>
                  <div className="flex flex-wrap gap-1">
                    {(pushPreview.entry.returned_barcodes || []).map((c) => (
                      <span key={c} className={`px-2 py-1 rounded text-xs font-mono ${isDarkMode ? 'bg-slate-700 text-slate-100' : 'bg-gray-100 text-gray-800'}`}>{c}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className={`sticky bottom-0 px-6 py-3 border-t flex justify-end gap-2 ${isDarkMode ? 'border-slate-700 bg-slate-800' : 'border-gray-200 bg-white'}`}>
              {onOpenApp && pushPreview.result?.pushed_to_id && (
                <button
                  onClick={() => {
                    const targetApp = pushPreview.kind === 'po' ? 'purchase' : 'co-purchase';
                    onOpenApp(targetApp, { tab: 'gr', highlightGrId: pushPreview.result.pushed_to_id });
                  }}
                  className="px-4 py-2 bg-indigo-500 text-white rounded-lg hover:bg-indigo-600 flex items-center gap-2"
                  data-testid="push-open-in-app"
                >
                  Open in {pushPreview.kind === 'po' ? 'Purchase' : 'CO Purchase'} App
                </button>
              )}
              <button onClick={() => setPushPreview(null)} className="px-4 py-2 bg-teal-500 text-white rounded-lg hover:bg-teal-600" data-testid="push-preview-done">Done</button>
            </div>
          </div>
        </div>
      )}

      <NotEnoughBalanceDialog
        open={!!stockAlert}
        barcode={stockAlert?.barcode}
        reason={stockAlert?.reason}
        isDarkMode={isDarkMode}
        onClose={() => setStockAlert(null)}
      />
    </AppWrapper>
  );
};

export default GREntryApp;
