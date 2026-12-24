// Thin shell — owns the tab nav + F-key hotkeys + cross-tab state (recall
// from held bills, return-adjustment credit). Each tab lives in its own file
// under apps/billing/ for maintainability.
import React, { useState, useEffect, useRef } from 'react';
import { ScanLine, UserPlus, Undo2, Receipt as ReceiptIcon, PauseCircle, ChevronDown, LayoutGrid, EyeOff } from 'lucide-react';
import { AppWrapper } from '../App';
import { cardBg, textSub } from './billing/shared';
import SaleTab from './billing/SaleTab';
import SaleReturnTab from './billing/SaleReturnTab';
import SalesHistoryTab from './billing/SalesHistoryTab';
import HeldBillsTab from './billing/HeldBillsTab';
import CustomerDataTab from './billing/CustomerDataTab';

const BillingApp = ({ onBack, isDarkMode, toggleTheme, initialAction }) => {
  const [activeTab, setActiveTab] = useState('sale');
  // Cross-tab state -------------------------------------------------------
  // `pendingRecall` carries a held-bill snapshot back into the SaleTab when
  // the cashier hits "Recall" on the Held Bills tab. Consumed (and cleared)
  // by SaleTab on mount / when it changes.
  const [pendingRecall, setPendingRecall] = useState(null);
  // `adjustCredit` is the rupee value the cashier is carrying from the
  // SaleReturn tab into a fresh bill via the "Exchange" button. It appears as
  // a negative deduction on the new bill until the bill is saved (or cleared).
  const [adjustCredit, setAdjustCredit] = useState(0);
  const [adjustReturnId, setAdjustReturnId] = useState(null);
  // `exchangeReturns` carries the list of returned-item barcodes (with
  // metadata) from the Sale Return tab into a fresh bill. When the bill is
  // saved we send these to the backend so each is marked `exchanged` (NOT
  // `returned`) and no `sale_returns` record is created — keeping the
  // Sale Return report value intact for true exchanges.
  const [exchangeReturns, setExchangeReturns] = useState([]);

  // Whether the horizontal tab bar is visible. Persisted per-user so the
  // cashier's choice survives reloads. Default = HIDDEN so the sale/billing
  // grid gets the full vertical space (the "New Bill ▼" dropdown in the
  // header is always available for switching tabs).
  const [tabsVisible, setTabsVisible] = useState(() => {
    try { return localStorage.getItem('billing_tabs_visible') === '1'; } catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem('billing_tabs_visible', tabsVisible ? '1' : '0'); } catch { /* silent */ }
  }, [tabsVisible]);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    const onDoc = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const tabs = [
    { id: 'sale', label: 'New Bill', icon: ScanLine, hotkey: 'F6' },
    { id: 'return', label: 'Sale Return', icon: Undo2, hotkey: 'F7' },
    { id: 'history', label: 'Sales History', icon: ReceiptIcon, hotkey: 'F8' },
    { id: 'held', label: 'Held Bills', icon: PauseCircle, hotkey: 'F10' },
    { id: 'customers', label: 'Customer Data', icon: UserPlus, hotkey: 'F9' },
  ];

  // F-key tab navigation works anywhere in the BillingApp (even with focus
  // inside an input). F1-F4 + F12 stay inside SaleTab for payment modes /hold.
  useEffect(() => {
    const onKey = (e) => {
      const map = {
        F6: 'sale', F7: 'return', F8: 'history',
        F10: 'held', F9: 'customers',
      };
      const next = map[e.key];
      if (!next) return;
      e.preventDefault();
      setActiveTab(next);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Deep-link from Global Search (Ctrl+K):
  //  - initialAction.tab === 'history' + bill_no → jump to Sales History and pre-fill its bill filter
  //  - initialAction.tab === 'customers' + phone → jump to Customer Data and pre-fill phone filter
  useEffect(() => {
    if (!initialAction) return;
    if (initialAction.tab) setActiveTab(initialAction.tab);
  }, [initialAction]);

  // Triggered by the Held Bills tab — move the snapshot into pendingRecall,
  // remove it from localStorage, switch to Sale tab.
  const recallHeld = (idx) => {
    try {
      const held = JSON.parse(localStorage.getItem('billing_held') || '[]');
      const snap = held[idx];
      if (!snap) return;
      const next = held.filter((_, i) => i !== idx);
      localStorage.setItem('billing_held', JSON.stringify(next));
      setPendingRecall({ ...snap, _t: Date.now() });
      setActiveTab('sale');
    } catch { /* silent */ }
  };

  // Triggered by SaleReturn → "Exchange": carry the returned items + credit
  // into the Sale tab so the cashier can scan the new items. On bill save,
  // the new sale POST includes `exchange_returned_barcodes` and the backend
  // marks each as `exchanged` (no sale_return record is created).
  const startExchange = ({ creditAmount, returnId, pendingReturns }) => {
    setAdjustCredit(Number(creditAmount) || 0);
    setAdjustReturnId(returnId || null);
    setExchangeReturns(Array.isArray(pendingReturns) ? pendingReturns : []);
    setActiveTab('sale');
  };

  const activeTabMeta = tabs.find(t => t.id === activeTab) || tabs[0];
  const ActiveIcon = activeTabMeta.icon;

  // "Tabs" fancy dropdown button rendered in the app top bar (to the left
  // of the "Dark" toggle). Doubles as a tab picker when the horizontal
  // tab strip is hidden — so the cashier can still jump between tabs in
  // one click even with the strip collapsed.
  const tabsDropdown = (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setMenuOpen(o => !o)}
        data-testid="billing-tabs-menu-btn"
        title={tabsVisible ? 'Hide tab strip' : 'Show tab strip'}
        className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-500 hover:to-rose-500 text-white"
      >
        <ActiveIcon className="w-4 h-4" />
        <span className="text-xs font-semibold">{activeTabMeta.label}</span>
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
      </button>
      {menuOpen && (
        <div
          data-testid="billing-tabs-menu"
          className={`absolute left-0 top-full mt-1 w-60 rounded-xl overflow-hidden shadow-2xl border z-50 ${isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-800'}`}
        >
          <button
            onClick={() => { setTabsVisible(v => !v); setMenuOpen(false); }}
            data-testid="billing-toggle-tab-strip"
            className={`w-full flex items-center gap-2 px-3 py-2.5 text-xs font-semibold border-b ${isDarkMode ? 'border-slate-700 bg-slate-900/50 hover:bg-slate-700' : 'border-slate-200 bg-slate-50 hover:bg-slate-100'}`}
          >
            {tabsVisible ? <EyeOff className="w-4 h-4" /> : <LayoutGrid className="w-4 h-4" />}
            {tabsVisible ? 'Hide tab strip' : 'Show tab strip'}
          </button>
          {tabs.map(t => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => { setActiveTab(t.id); setMenuOpen(false); }}
                data-testid={`billing-menu-tab-${t.id}`}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${active
                  ? (isDarkMode ? 'bg-blue-600/40 text-white' : 'bg-blue-50 text-blue-800')
                  : (isDarkMode ? 'hover:bg-slate-700' : 'hover:bg-slate-100')}`}
              >
                <span className="flex items-center gap-2">
                  <Icon className="w-3.5 h-3.5" /> {t.label}
                </span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${isDarkMode ? 'bg-slate-700 text-slate-300' : 'bg-slate-100 text-slate-600'}`}>{t.hotkey}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <AppWrapper appId="billing" onBack={onBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme} extraControls={tabsDropdown}>
      {tabsVisible && (
        <div className={`flex gap-1 mb-2 p-1.5 rounded-lg border ${cardBg(isDarkMode)}`}>
          {tabs.map(t => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            // Customer tab keeps its pink-rose accent; the other tabs share the
            // blue → indigo POS palette used inside SaleTab/SaleReturnTab/SalesHistoryTab/HeldBillsTab.
            const activeGradient = t.id === 'customers'
              ? 'bg-gradient-to-r from-pink-500 to-rose-600'
              : 'bg-gradient-to-r from-blue-600 to-indigo-700';
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                data-testid={`billing-tab-${t.id}`}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-md font-semibold transition-all text-sm ${
                  active
                    ? `${activeGradient} text-white shadow`
                    : `${textSub(isDarkMode)} hover:${isDarkMode ? 'text-white' : 'text-gray-900'}`
                }`}
              >
                <Icon className="w-4 h-4" /> {t.label}
                <span className={`ml-1 text-[11px] px-1.5 py-0.5 rounded font-bold ${active ? 'bg-white/25 text-white' : 'bg-slate-500/20'}`}>{t.hotkey}</span>
              </button>
            );
          })}
        </div>
      )}

      {activeTab === 'sale' && (
        <SaleTab
          isDarkMode={isDarkMode}
          tabsVisible={tabsVisible}
          pendingRecall={pendingRecall}
          clearPendingRecall={() => setPendingRecall(null)}
          adjustCredit={adjustCredit}
          adjustReturnId={adjustReturnId}
          exchangeReturns={exchangeReturns}
          clearAdjust={() => { setAdjustCredit(0); setAdjustReturnId(null); setExchangeReturns([]); }}
        />
      )}
      {activeTab === 'return' && (
        <SaleReturnTab
          isDarkMode={isDarkMode}
          onExchange={startExchange}
        />
      )}
      {activeTab === 'history' && <div className="big-tab"><SalesHistoryTab isDarkMode={isDarkMode} initialAction={initialAction} /></div>}
      {activeTab === 'held' && (
        <div className="big-tab"><HeldBillsTab
          isDarkMode={isDarkMode}
          onRecall={recallHeld}
        /></div>
      )}
      {activeTab === 'customers' && <CustomerDataTab isDarkMode={isDarkMode} initialAction={initialAction} />}
    </AppWrapper>
  );
};

// Keep the named re-export so any older imports that did
// `import { CustomerDataTab } from './apps/BillingApp'` still resolve.
export { default as CustomerDataTab } from './billing/CustomerDataTab';

export default BillingApp;
