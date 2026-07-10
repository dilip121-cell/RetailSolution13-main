// Thin shell — owns the tab nav + F-key hotkeys + cross-tab state (recall
// from held bills, return-adjustment credit). Each tab lives in its own file
// under apps/billing/ for maintainability.
import React, { useState, useEffect } from 'react';
import { ScanLine, UserPlus, Undo2, Receipt as ReceiptIcon, PauseCircle } from 'lucide-react';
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

  return (
    <AppWrapper appId="billing" onBack={onBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme}>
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

      {activeTab === 'sale' && (
        <SaleTab
          isDarkMode={isDarkMode}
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
      {activeTab === 'history' && <SalesHistoryTab isDarkMode={isDarkMode} initialAction={initialAction} />}
      {activeTab === 'held' && (
        <HeldBillsTab
          isDarkMode={isDarkMode}
          onRecall={recallHeld}
        />
      )}
      {activeTab === 'customers' && <CustomerDataTab isDarkMode={isDarkMode} initialAction={initialAction} />}
    </AppWrapper>
  );
};

// Keep the named re-export so any older imports that did
// `import { CustomerDataTab } from './apps/BillingApp'` still resolve.
export { default as CustomerDataTab } from './billing/CustomerDataTab';

export default BillingApp;
