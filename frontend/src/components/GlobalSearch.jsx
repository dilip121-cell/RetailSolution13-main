// Global Search palette — opened with Ctrl+K (or Cmd+K on Mac). Lets the
// shopkeeper jump from anywhere in the app to a specific invoice, barcode,
// supplier, customer, employee or product. Search is scoped: the user picks
// the category first (or "All"), then types the query. Up/Down arrows
// navigate results, Enter opens the selected item in the appropriate app.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import {
  Search, X, ShoppingCart, Package, Users, UserCog, Barcode as BarcodeIcon,
  Receipt, Boxes,
} from 'lucide-react';

const CATEGORIES = [
  { id: 'all',       label: 'All',         icon: Search },
  { id: 'invoice',   label: 'Invoices',    icon: Receipt },
  { id: 'barcode',   label: 'Barcodes',    icon: BarcodeIcon },
  { id: 'supplier',  label: 'Suppliers',   icon: ShoppingCart },
  { id: 'customer',  label: 'Customers',   icon: Users },
  { id: 'employee',  label: 'Employees',   icon: UserCog },
  { id: 'product',   label: 'Products',    icon: Package },
  { id: 'sale',      label: 'Bills (Sale)', icon: Boxes },
];

const GlobalSearch = ({ open, onClose, onJump, isDarkMode, apiBase }) => {
  const [category, setCategory] = useState('all');
  const [q, setQ] = useState('');
  const [data, setData] = useState({ suppliers: [], purchases: [], coPurchases: [],
    items: [], customers: [], employees: [], sales: [] });
  const [loading, setLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef(null);

  // Reset state every time the palette opens.
  useEffect(() => {
    if (!open) return;
    setQ('');
    setCategory('all');
    setActiveIdx(0);
    setTimeout(() => inputRef.current?.focus(), 50);
    (async () => {
      setLoading(true);
      try {
        const [s, p, cp, it, cu, em, sa] = await Promise.all([
          axios.get(`${apiBase}/suppliers`).catch(() => ({ data: [] })),
          axios.get(`${apiBase}/purchases`).catch(() => ({ data: [] })),
          axios.get(`${apiBase}/co-purchases`).catch(() => ({ data: [] })),
          axios.get(`${apiBase}/items`).catch(() => ({ data: [] })),
          axios.get(`${apiBase}/customers`).catch(() => ({ data: [] })),
          axios.get(`${apiBase}/employees`).catch(() => ({ data: [] })),
          axios.get(`${apiBase}/sales`).catch(() => ({ data: [] })),
        ]);
        setData({
          coSuppliers: (await axios.get(`${apiBase}/co-suppliers`).catch(() => ({ data: [] }))).data,
          suppliers: s.data || [], purchases: p.data || [], coPurchases: cp.data || [],
          items: it.data || [], customers: cu.data || [], employees: em.data || [],
          sales: sa.data || [],
        });
      } finally {
        setLoading(false);
      }
    })();
  }, [open, apiBase]);

  // Flatten everything into a uniform [{type, label, sub, payload}] list,
  // filtered by category + query. IMPORTANT: while the query is empty we
  // return NO results — the palette should only surface records the user
  // has actually asked for (otherwise 15k records would flood the list).
  const results = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return [];
    const list = [];
    const add = (type, label, sub, payload) => list.push({ type, label, sub, payload });

    const hit = (s) => (s || '').toString().toLowerCase().includes(query);

    if (category === 'all' || category === 'invoice') {
      data.purchases.forEach((p) => {
        if (hit(p.invoice_no) || hit(p.supplier))
          add('invoice', `${p.invoice_no} · ${p.supplier}`, `Purchase · ₹${(p.net || 0).toFixed(2)} · ${p.invoice_date || ''}`,
              { app: 'purchase', tab: 'reports', id: p.id, invoice_no: p.invoice_no });
      });
      data.coPurchases.forEach((p) => {
        if (hit(p.challan) || hit(p.supplier))
          add('invoice', `${p.challan} · ${p.supplier}`, `CO Purchase · ₹${(p.final_amount || 0).toFixed(2)} · ${p.date || ''}`,
              { app: 'co-purchase', tab: 'reports', id: p.id, challan: p.challan });
      });
    }
    if (category === 'all' || category === 'sale') {
      data.sales.forEach((s) => {
        if (hit(s.bill_no) || hit(s.customer_name) || hit(s.customer_phone))
          add('sale', `${s.bill_no || '(no bill no)'} · ${s.customer_name || s.customer_phone || '-'}`,
              `Sale · ₹${(s.final || s.total || 0).toFixed(2)} · ${s.date || s.created_at?.slice(0,10) || ''}`,
              { app: 'billing', tab: 'history', id: s.id, bill_no: s.bill_no });
      });
    }
    if (category === 'all' || category === 'barcode') {
      // Walk every barcode in every purchase / co-purchase.
      const pushBcs = (rows, key, isCO) => {
        rows.forEach((p) => {
          (p[key] || []).forEach((ri) => {
            (ri.barcodes || []).forEach((bc) => {
              if (hit(bc.code)) {
                add('barcode', bc.code, `${ri.item || ri.name || ''} · ${p.supplier} · ${bc.status || 'in_stock'}`,
                    { app: isCO ? 'co-purchase' : 'purchase', tab: 'reports', id: p.id, barcode: bc.code });
              }
            });
          });
        });
      };
      pushBcs(data.purchases, 'ref_items', false);
      pushBcs(data.coPurchases, 'items', true);
    }
    if (category === 'all' || category === 'supplier') {
      (data.coSuppliers || []).forEach((s) => {
        if (hit(s.name) || hit(s.contact) || hit(s.gst))
          add('supplier', s.name, `CO · ${s.contact || '-'}`, { app: 'co-purchase', tab: 'master', id: s.id });
      });
      data.suppliers.forEach((s) => {
        if (hit(s.name) || hit(s.contact) || hit(s.gst))
          add('supplier', s.name, `${s.contact || '-'}${s.gst ? ' · GST: ' + s.gst : ''}`,
              { app: 'purchase', tab: 'master', id: s.id });
      });
    }
    if (category === 'all' || category === 'customer') {
      data.customers.forEach((c) => {
        if (hit(c.name) || hit(c.phone))
          add('customer', c.name || c.phone || '(unnamed)', `${c.phone || ''}${c.size ? ' · Size ' + c.size : ''}`,
              { app: 'billing', tab: 'customers', id: c.id, phone: c.phone });
      });
    }
    if (category === 'all' || category === 'employee') {
      data.employees.forEach((e) => {
        if (hit(e.name) || hit(e.mobile))
          add('employee', e.name, `${e.mobile || '-'}${e.basic ? ' · ₹' + e.basic : ''}`,
              { app: 'employee', id: e.id });
      });
    }
    if (category === 'all' || category === 'product') {
      data.items.forEach((it) => {
        if (hit(it.name))
          add('product', it.name, 'Master item',
              { app: 'purchase', tab: 'master', id: it.id });
      });
    }
    return list.slice(0, 100); // cap to keep the palette snappy
  }, [data, q, category]);

  // Reset highlighted row whenever the result set shrinks.
  useEffect(() => { setActiveIdx(0); }, [q, category]);

  // Keyboard navigation.
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((i) => Math.min(results.length - 1, i + 1));
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((i) => Math.max(0, i - 1));
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const sel = results[activeIdx];
        if (sel) {
          onJump?.(sel.payload);
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, results, activeIdx, onClose, onJump]);

  if (!open) return null;

  const overlay = 'fixed inset-0 z-[100] flex items-start justify-center pt-20 bg-black/55 backdrop-blur-sm';
  const panelCls = isDarkMode
    ? 'w-full max-w-2xl rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl'
    : 'w-full max-w-2xl rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl';
  const inputCls = isDarkMode
    ? 'flex-1 bg-transparent outline-none placeholder:text-slate-500 text-base'
    : 'flex-1 bg-transparent outline-none placeholder:text-slate-400 text-base';
  const subText = isDarkMode ? 'text-slate-400' : 'text-slate-500';
  const chipActive = 'bg-gradient-to-br from-blue-600 to-indigo-700 text-white border-transparent shadow';
  const chipIdle = isDarkMode
    ? 'bg-slate-800 text-slate-300 border-slate-600 hover:bg-slate-700'
    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100';

  return (
    <div className={overlay} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} data-testid="global-search-overlay">
      <div className={panelCls} data-testid="global-search-panel">
        <div className={`flex items-center gap-3 px-4 py-3 border-b ${isDarkMode ? 'border-slate-700' : 'border-slate-200'}`}>
          <Search className="w-5 h-5 opacity-70" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={category === 'all'
              ? 'Search invoices, barcodes, suppliers, customers, employees, products…'
              : `Search ${CATEGORIES.find(c => c.id === category)?.label.toLowerCase()}…`}
            className={inputCls}
            data-testid="global-search-input"
          />
          <button onClick={onClose} className={`p-1 rounded ${isDarkMode ? 'hover:bg-slate-700' : 'hover:bg-slate-100'}`} data-testid="global-search-close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pt-3 pb-2 flex flex-wrap gap-1.5" data-testid="global-search-chips">
          {CATEGORIES.map((c) => {
            const Icon = c.icon;
            const active = category === c.id;
            return (
              <button
                key={c.id}
                onClick={() => { setCategory(c.id); inputRef.current?.focus(); }}
                data-testid={`global-search-chip-${c.id}`}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold transition-colors ${active ? chipActive : chipIdle}`}
              >
                <Icon className="w-3.5 h-3.5" /> {c.label}
              </button>
            );
          })}
        </div>

        <div className="max-h-[55vh] overflow-y-auto px-2 py-1.5" data-testid="global-search-results">
          {loading && (
            <div className={`px-4 py-6 text-sm ${subText}`}>Loading…</div>
          )}
          {!loading && results.length === 0 && (
            <div className={`px-4 py-6 text-sm ${subText}`}>
              {q ? 'No matches found.' : 'Start typing to search across every record.'}
            </div>
          )}
          {!loading && results.map((r, idx) => {
            const Icon = (CATEGORIES.find(c => c.id === r.type) || {}).icon || Search;
            const isActive = idx === activeIdx;
            return (
              <button
                key={`${r.type}-${idx}`}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => { onJump?.(r.payload); onClose(); }}
                data-testid={`global-search-result-${idx}`}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left text-sm transition-colors ${
                  isActive
                    ? (isDarkMode ? 'bg-blue-600/30 text-white' : 'bg-blue-50 text-slate-900')
                    : (isDarkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100')
                }`}
              >
                <span className={`shrink-0 w-7 h-7 rounded-md flex items-center justify-center ${isDarkMode ? 'bg-slate-800' : 'bg-slate-100'}`}>
                  <Icon className="w-3.5 h-3.5" />
                </span>
                <span className="flex-1 min-w-0">
                  <div className="font-semibold truncate">{r.label}</div>
                  <div className={`text-xs truncate ${subText}`}>{r.sub}</div>
                </span>
                <span className={`text-[10px] uppercase tracking-wide font-semibold ${subText}`}>{r.type}</span>
              </button>
            );
          })}
        </div>

        <div className={`px-4 py-2 border-t ${isDarkMode ? 'border-slate-700' : 'border-slate-200'} flex items-center justify-between text-[11px] ${subText}`}>
          <span>↑↓ navigate · ↵ open · Esc close</span>
          <span><kbd className={`px-1.5 py-0.5 rounded ${isDarkMode ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-700'}`}>Ctrl</kbd> + <kbd className={`px-1.5 py-0.5 rounded ${isDarkMode ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-700'}`}>K</kbd></span>
        </div>
      </div>
    </div>
  );
};

export default GlobalSearch;
