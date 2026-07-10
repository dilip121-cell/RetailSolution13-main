import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Eye, MessageCircle } from 'lucide-react';
import { API } from '../../App';
import { cardBg, textMain, textSub, fmt, Modal } from './shared';
import WhatsAppShareModal from '../../components/WhatsAppShareModal';

const CustomerBillsModal = ({ customer, onClose, isDarkMode }) => {
  const [bills, setBills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState(null); // expanded bill id
  const [waBill, setWaBill] = useState(null); // bill to share via WhatsApp
  // Iter 26: also fetch the AUTHORITATIVE loyalty balance from the server
  // so the "Current balance" pill stays correct even when the parent's
  // cached `customer.loyalty_points` was rendered before a settings save
  // auto-recomputed the balance on the backend.
  const [liveBalance, setLiveBalance] = useState(
    Number(customer.loyalty_points || 0),
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const phoneDigits = String(customer.phone || '').replace(/\D/g, '');
        // Re-pull sales + live loyalty balance in parallel — both keep
        // the modal in sync with any recent auto-recompute.
        const reqs = [axios.get(`${API}/sales`)];
        if (phoneDigits) {
          reqs.push(axios.get(`${API}/loyalty/by-phone/${phoneDigits}`).catch(() => null));
        }
        const [salesRes, balRes] = await Promise.all(reqs);
        if (!cancelled && balRes && balRes.data && balRes.data.points !== undefined) {
          setLiveBalance(Number(balRes.data.points || 0));
        }
        const res = salesRes;
        // Normalise: digits-only phone, lowercase trimmed name. Match a sale
        // when EITHER the phones match OR the names match. This handles bills
        // saved without a phone, formatted with +91 / spaces / dashes, or
        // customers identified by name only (e.g. walk-in regulars).
        const digits = (v) => String(v || '').replace(/\D/g, '');
        const norm = (v) => String(v || '').trim().toLowerCase();
        const targetPhone = digits(customer.phone);
        const targetName = norm(customer.name);
        const all = res.data || [];
        const mine = all.filter(s => {
          const sp = digits(s.customer_phone);
          const sn = norm(s.customer_name);
          const phoneMatch = targetPhone && sp && sp === targetPhone;
          const nameMatch = targetName && sn && sn === targetName;
          return phoneMatch || nameMatch;
        });
        // Newest first
        mine.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
        if (!cancelled) setBills(mine);
      } catch { toast.error('Failed to load bills'); }
      if (!cancelled) setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [customer.phone, customer.name]);

  const totalSpend = bills.reduce((s, b) => s + (Number(b.total) || 0), 0);
  const totalItems = bills.reduce((s, b) => s + ((b.items || []).length || 0), 0);
  // Loyalty roll-up — only bills that touched loyalty points are listed
  // separately so the cashier can quickly explain "you used X pts on this bill".
  const loyaltyBills = bills.filter(b => Number(b.points_redeemed || 0) > 0 || Number(b.points_earned || 0) > 0);
  const totalRedeemed = bills.reduce((s, b) => s + (Number(b.points_redeemed) || 0), 0);
  const totalEarned = bills.reduce((s, b) => s + (Number(b.points_earned) || 0), 0);
  const currentBalance = liveBalance;

  return (
    <Modal onClose={onClose} isDarkMode={isDarkMode} title={`Purchase History — ${customer.name || customer.phone}`}>
      <div className="grid grid-cols-3 gap-3 mb-4">
        <div className={`p-3 rounded-lg border ${cardBg(isDarkMode)}`}>
          <div className={`text-xs ${textSub(isDarkMode)}`}>Total Bills</div>
          <div className={`text-xl font-semibold ${textMain(isDarkMode)}`} data-testid="customer-bills-count">{bills.length}</div>
        </div>
        <div className={`p-3 rounded-lg border ${cardBg(isDarkMode)}`}>
          <div className={`text-xs ${textSub(isDarkMode)}`}>Total Items</div>
          <div className={`text-xl font-semibold ${textMain(isDarkMode)}`}>{totalItems}</div>
        </div>
        <div className={`p-3 rounded-lg border ${cardBg(isDarkMode)}`}>
          <div className={`text-xs ${textSub(isDarkMode)}`}>Lifetime Spend</div>
          <div className={`text-xl font-semibold text-emerald-500`} data-testid="customer-bills-total">{fmt(totalSpend)}</div>
        </div>
      </div>

      {/* Loyalty roll-up + redemption history */}
      <div className={`mb-4 p-3 rounded-lg border ${isDarkMode ? 'border-amber-500/40 bg-amber-500/10' : 'border-amber-300 bg-amber-50'}`} data-testid="customer-loyalty-history">
        <div className="flex items-center justify-between mb-2">
          <div className={`text-sm font-bold ${isDarkMode ? 'text-amber-300' : 'text-amber-700'}`}>Loyalty Points History</div>
          <div className={`text-xs ${isDarkMode ? 'text-amber-300' : 'text-amber-700'}`}>
            Current balance: <span className="font-extrabold text-base" data-testid="customer-loyalty-current">{currentBalance}p</span>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 mb-2">
          <div className={`p-2 rounded ${isDarkMode ? 'bg-slate-900/40' : 'bg-white'} text-center`}>
            <div className={`text-[10px] uppercase ${textSub(isDarkMode)}`}>Earned (lifetime)</div>
            <div className="text-base font-bold text-emerald-500" data-testid="customer-loyalty-earned">+{totalEarned}p</div>
          </div>
          <div className={`p-2 rounded ${isDarkMode ? 'bg-slate-900/40' : 'bg-white'} text-center`}>
            <div className={`text-[10px] uppercase ${textSub(isDarkMode)}`}>Redeemed (lifetime)</div>
            <div className="text-base font-bold text-rose-500" data-testid="customer-loyalty-redeemed">-{totalRedeemed}p</div>
          </div>
          <div className={`p-2 rounded ${isDarkMode ? 'bg-slate-900/40' : 'bg-white'} text-center`}>
            <div className={`text-[10px] uppercase ${textSub(isDarkMode)}`}>Net (earned − redeemed)</div>
            <div className={`text-base font-bold ${textMain(isDarkMode)}`} data-testid="customer-loyalty-net">{totalEarned - totalRedeemed}p</div>
          </div>
        </div>
        {loyaltyBills.length === 0 ? (
          <div className={`text-xs italic ${textSub(isDarkMode)}`} data-testid="customer-loyalty-empty">
            No loyalty activity yet — once a bill earns or redeems points, the per-bill detail will appear here.
          </div>
        ) : (
          <div className="overflow-x-auto rounded max-h-48 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0">
                <tr className={`${isDarkMode ? 'bg-slate-700/80 text-slate-300' : 'bg-amber-100 text-amber-800'}`}>
                  <th className="px-2 py-1 text-left">Bill No</th>
                  <th className="px-2 py-1 text-left">Date</th>
                  <th className="px-2 py-1 text-right">Bill Total</th>
                  <th className="px-2 py-1 text-right">Earned</th>
                  <th className="px-2 py-1 text-right">Redeemed</th>
                </tr>
              </thead>
              <tbody>
                {loyaltyBills.map(b => (
                  <tr key={`ly-${b.id}`} className={`border-t ${isDarkMode ? 'border-slate-700' : 'border-amber-200'} ${textMain(isDarkMode)}`} data-testid={`customer-loyalty-row-${b.bill_no || b.id}`}>
                    <td className="px-2 py-1 font-mono">{b.bill_no || '-'}</td>
                    <td className="px-2 py-1">{(b.date || (b.created_at || '').slice(0, 10)) || '-'}</td>
                    <td className="px-2 py-1 text-right">{fmt(b.total)}</td>
                    <td className="px-2 py-1 text-right text-emerald-500 font-semibold">
                      {Number(b.points_earned) ? `+${Number(b.points_earned)}p` : '—'}
                    </td>
                    <td className="px-2 py-1 text-right text-rose-500 font-semibold">
                      {Number(b.points_redeemed) ? `-${Number(b.points_redeemed)}p` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="overflow-x-auto rounded-lg max-h-[60vh] overflow-y-auto" data-testid="customer-bills-table">
        <table className="w-full text-base">
          <thead className="sticky top-0">
            <tr className={`${isDarkMode ? 'bg-slate-700/80 text-slate-300' : 'bg-gray-100 text-gray-700'}`}>
              <th className="px-3 py-2 text-left">Bill No</th>
              <th className="px-3 py-2 text-left">Date</th>
              <th className="px-3 py-2 text-left">Mode</th>
              <th className="px-3 py-2 text-right">Items</th>
              <th className="px-3 py-2 text-right">Subtotal</th>
              <th className="px-3 py-2 text-right">Discount</th>
              <th className="px-3 py-2 text-right">Total</th>
              <th className="px-3 py-2 text-center">WA</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={9} className={`text-center py-6 ${textSub(isDarkMode)}`}>Loading…</td></tr>
            ) : bills.length === 0 ? (
              <tr><td colSpan={9} className={`text-center py-6 ${textSub(isDarkMode)}`} data-testid="customer-bills-empty">No bills yet for this customer.</td></tr>
            ) : bills.map(b => {
              const expanded = openId === b.id;
              return (
                <React.Fragment key={b.id}>
                  <tr className={`border-t ${isDarkMode ? 'border-slate-700' : 'border-gray-200'} ${textMain(isDarkMode)}`} data-testid={`customer-bill-row-${b.bill_no || b.id}`}>
                    <td className="px-3 py-2 font-mono">{b.bill_no || '-'}</td>
                    <td className="px-3 py-2">{(b.date || (b.created_at || '').slice(0, 10)) || '-'}</td>
                    <td className="px-3 py-2">{b.payment_mode || 'Cash'}</td>
                    <td className="px-3 py-2 text-right">{(b.items || []).length}</td>
                    <td className="px-3 py-2 text-right">{fmt(b.subtotal)}</td>
                    <td className="px-3 py-2 text-right">{fmt(b.discount)}</td>
                    <td className="px-3 py-2 text-right font-semibold text-emerald-500">{fmt(b.total)}</td>
                    <td className="px-3 py-2 text-center">
                      <button
                        onClick={() => setWaBill(b)}
                        className="text-emerald-500 hover:text-emerald-400"
                        title="Send Thank-you on WhatsApp"
                        data-testid={`customer-bill-wa-${b.bill_no || b.id}`}
                      >
                        <MessageCircle className="w-4 h-4" />
                      </button>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        onClick={() => setOpenId(expanded ? null : b.id)}
                        className="text-blue-400 hover:text-blue-300"
                        title={expanded ? 'Hide items' : 'Show items'}
                        data-testid={`customer-bill-toggle-${b.bill_no || b.id}`}
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                  {expanded && (
                    <tr className={isDarkMode ? 'bg-slate-800/40' : 'bg-gray-50'}>
                      <td colSpan={9} className="px-3 py-2">
                        <div className="text-xs">
                          <div className={`font-semibold mb-1 ${textSub(isDarkMode)}`}>Line items</div>
                          <table className="w-full">
                            <thead>
                              <tr className={textSub(isDarkMode)}>
                                <th className="text-left py-1 pr-3">Barcode</th>
                                <th className="text-left py-1 pr-3">Item</th>
                                <th className="text-left py-1 pr-3">Brand</th>
                                <th className="text-left py-1 pr-3">Size</th>
                                <th className="text-right py-1 pr-3">Price</th>
                                <th className="text-left py-1 pr-3">Salesman</th>
                                <th className="text-left py-1 pr-3">Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(b.items || []).map((it, i) => (
                                <tr key={i} className={textMain(isDarkMode)}>
                                  <td className="py-1 pr-3 font-mono">{it.barcode || '-'}</td>
                                  <td className="py-1 pr-3">{it.item || it.name || '-'}</td>
                                  <td className="py-1 pr-3">{it.brand || '-'}</td>
                                  <td className="py-1 pr-3">{it.size || '-'}</td>
                                  <td className="py-1 pr-3 text-right">{fmt(it.sell_price ?? it.selling_price ?? it.price ?? it.mrp)}</td>
                                  <td className="py-1 pr-3">{it.salesperson_number || '-'}</td>
                                  <td className="py-1 pr-3">
                                    {it.returned
                                      ? <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-500 text-[10px]">Returned</span>
                                      : <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-500 text-[10px]">Sold</span>}
                                  </td>
                                </tr>
                              ))}
                              {(b.items || []).length === 0 && (
                                <tr><td colSpan={7} className={`py-2 text-center ${textSub(isDarkMode)}`}>No line items recorded.</td></tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex justify-end">
        <button onClick={onClose} data-testid="customer-bills-close" className="px-4 py-2 rounded-lg bg-pink-500 text-white hover:bg-pink-600">Close</button>
      </div>

      <WhatsAppShareModal
        open={!!waBill}
        onClose={() => setWaBill(null)}
        customer={customer}
        bill={waBill ? { bill_no: waBill.bill_no, total: waBill.total } : null}
        isDarkMode={isDarkMode}
      />
    </Modal>
  );
};

export default CustomerBillsModal;
