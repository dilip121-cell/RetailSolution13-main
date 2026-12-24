import React, { useState, useEffect } from 'react';
import SupplierLedger from '../components/SupplierLedger';
import axios from 'axios';
import { 
  Plus, Save, X, ChevronLeft, ChevronRight, Trash2, Search,
  Package, FileText, BarChart3, Settings, Edit2, Check, CreditCard, Eye,
  Barcode as BarcodeIcon
} from 'lucide-react';
import { AppWrapper, API } from '../App';
import AddItemWizard from '../components/AddItemWizard';
import BarcodeViewer from '../components/BarcodeViewer';
import { useSettings, recordMasters } from '../utils/settings';

const COPurchaseApp = ({ onBack, isDarkMode, toggleTheme, initialAction }) => {
  const [activeTab, setActiveTab] = useState('entry');
  const [highlightGrId, setHighlightGrId] = useState(null);
  const [suppliers, setSuppliers] = useState([]);
  const [items, setItems] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const settings = useSettings();

  // Distinct Brand / Fit / Colour lists = union of (a) values from previously
  // saved CO purchases + (b) the persisted `masters` slice populated by the
  // wizard on every Add-Item, so a shopkeeper who typed "Levi's" on device 1
  // sees it as a dropdown suggestion on device 2 without ever needing to save
  // the invoice first.
  const [wizBrandOptions, wizFitOptions, wizColourOptions] = React.useMemo(() => {
    const brands = new Set();
    const fits = new Set();
    const colours = new Set();
    (purchases || []).forEach((p) => (p.items || []).forEach((it) => {
      if (it.brand) brands.add(String(it.brand).trim());
      if (it.fit) fits.add(String(it.fit).trim());
      const c = it.colour || it.color;
      if (c) colours.add(String(c).trim());
    }));
    (settings?.masters?.brands || []).forEach((v) => v && brands.add(String(v).trim()));
    (settings?.masters?.fits || []).forEach((v) => v && fits.add(String(v).trim()));
    (settings?.masters?.colours || []).forEach((v) => v && colours.add(String(v).trim()));
    const cmp = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' });
    return [
      Array.from(brands).filter(Boolean).sort(cmp),
      Array.from(fits).filter(Boolean).sort(cmp),
      Array.from(colours).filter(Boolean).sort(cmp),
    ];
  }, [purchases, settings]);
  const [grs, setGrs] = useState([]);
  const [payments, setPayments] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [currentGrIndex, setCurrentGrIndex] = useState(-1);
  const [editingId, setEditingId] = useState(null);
  const [searchChallan, setSearchChallan] = useState('');
  const [searchGrChallan, setSearchGrChallan] = useState('');
  
  const [formData, setFormData] = useState({
    supplier: '', challan: '', date: '', items: [], total_qty: 0,
    final_amount: 0, discount: 0, payment_status: 'Pending', payment_date: '', payment_mode: ''
  });
  
  const [grFormData, setGrFormData] = useState({
    supplier: '', challan: '', date: '', ref_challan: '', items: [], total_qty: 0,
    final_amount: 0, discount: 0
  });

  const [paymentForm, setPaymentForm] = useState({
    supplier: '', challan: '', challan_date: '', amount: 0, payment_date: '', payment_mode: '', reference: ''
  });
  // When the cashier opens an *existing* payment via "View Payment Details",
  // we cache its id so the form switches from "Save Payment" mode into
  // "Update / Delete Payment" mode. null while creating a new payment.
  const [editingPaymentId, setEditingPaymentId] = useState(null);
  
  const [newSupplier, setNewSupplier] = useState('');
  const [newItem, setNewItem] = useState('');
  const [dateFilter, setDateFilter] = useState(() => {
    const today = new Date().toISOString().slice(0, 10);
    return { from: today, to: today };
  });
  const [perfDateFilter, setPerfDateFilter] = useState({ from: '', to: '' });
  const [supplierFilter, setSupplierFilter] = useState('');

  // ===== New: Add Item Wizard / Barcode Viewer / GR Scanner =====
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardInitial, setWizardInitial] = useState(null);
  const [wizardEditIndex, setWizardEditIndex] = useState(-1);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerPurchase, setViewerPurchase] = useState(null);
  const [viewerAutoPrint, setViewerAutoPrint] = useState(false);

  const tabs = [
    { id: 'entry', name: 'Purchase Entry', icon: Plus },
    { id: 'gr', name: 'Goods Return', icon: Package },
    { id: 'payment', name: 'Payment', icon: CreditCard },
    { id: 'reports', name: 'Reports', icon: FileText },
    { id: 'ledger', name: 'Ledger', icon: FileText },
    { id: 'performance', name: 'Performance', icon: BarChart3 },
    { id: 'master', name: 'Master Data', icon: Settings },
  ];

  // Dynamic theme classes
  const cardClass = isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-white border-gray-300 shadow-sm';
  const inputClass = isDarkMode ? 'bg-slate-700 border-slate-600 text-white' : 'bg-white border-gray-300 text-gray-900';
  const labelClass = isDarkMode ? 'text-slate-400' : 'text-gray-600';
  const textClass = isDarkMode ? 'text-white' : 'text-gray-900';
  const tabBgClass = isDarkMode ? 'bg-slate-800/50' : 'bg-gray-100';
  const tabInactiveClass = isDarkMode ? 'text-slate-400 hover:bg-slate-700' : 'text-gray-600 hover:bg-gray-200';
  const tableHeaderClass = isDarkMode ? 'text-slate-400 border-slate-700' : 'text-gray-600 border-gray-300';
  const tableRowClass = isDarkMode ? 'text-white border-slate-700/50 hover:bg-slate-700/30' : 'text-gray-900 border-gray-200 hover:bg-gray-50';

  useEffect(() => {
    loadData();
  }, []);

  // Cross-app deep link from GR Entry → CO Purchase reports/GR tab.
  useEffect(() => {
    if (!initialAction || !initialAction.highlightGrId) return;
    if (initialAction.tab) setActiveTab(initialAction.tab);
    setHighlightGrId(initialAction.highlightGrId);
    const tryLoad = () => {
      const idx = grs.findIndex((g) => g.id === initialAction.highlightGrId);
      if (idx >= 0) {
        setCurrentGrIndex(idx);
        setGrFormData(grs[idx]);
      }
    };
    tryLoad();
    const t = setTimeout(tryLoad, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAction, grs.length]);

  useEffect(() => {
    if (!highlightGrId) return;
    const t = setTimeout(() => setHighlightGrId(null), 6000);
    return () => clearTimeout(t);
  }, [highlightGrId]);

  const loadData = async () => {
    try {
      const [suppRes, itemRes, purRes, grRes, payRes] = await Promise.all([
        axios.get(`${API}/co-suppliers`),
        axios.get(`${API}/items`),
        axios.get(`${API}/co-purchases`),
        axios.get(`${API}/co-grs`),
        axios.get(`${API}/payments`)
      ]);
      setSuppliers(suppRes.data);
      setItems(itemRes.data);
      setPurchases(purRes.data);
      setGrs(grRes.data);
      setPayments(payRes.data.filter(p => p.type === 'co_payment'));
    } catch (err) {
      console.error('Error loading data:', err);
    }
  };

  const calculateTotals = (itemsList, setData) => {
    const totalQty = itemsList.reduce((sum, i) => sum + (i.qty || 0), 0);
    const finalAmount = itemsList.reduce((sum, i) => sum + (i.total || 0), 0);
    setData(prev => ({ ...prev, items: itemsList, total_qty: totalQty, final_amount: finalAmount }));
  };

  const addLineItem = (type) => {
    const newItem = { name: '', description: '', qty: 0, rate: 0, total: 0 };
    if (type === 'purchase') {
      calculateTotals([...formData.items, newItem], setFormData);
    } else {
      calculateTotals([...grFormData.items, newItem], setGrFormData);
    }
  };

  const updateLineItem = (index, field, value, type) => {
    const data = type === 'purchase' ? formData : grFormData;
    const setData = type === 'purchase' ? setFormData : setGrFormData;
    const newItems = [...data.items];
    
    if (field === 'qty' || field === 'rate') {
      newItems[index][field] = parseFloat(value) || 0;
      newItems[index].total = newItems[index].qty * newItems[index].rate;
    } else {
      newItems[index][field] = value;
    }
    
    calculateTotals(newItems, setData);
  };

  const removeLineItem = (index, type) => {
    const data = type === 'purchase' ? formData : grFormData;
    const setData = type === 'purchase' ? setFormData : setGrFormData;
    calculateTotals(data.items.filter((_, i) => i !== index), setData);
  };

  // Search by Challan No
  const searchByChallan = () => {
    if (!searchChallan.trim()) return;
    const found = purchases.find(p => p.challan.toLowerCase() === searchChallan.toLowerCase().trim());
    if (found) {
      const index = purchases.findIndex(p => p.id === found.id);
      setCurrentIndex(index);
      setFormData(found);
      setEditingId(found.id);
      setSearchChallan('');
    } else {
      alert('Challan not found');
    }
  };

  // Search GR by Challan No
  const searchGRByChallan = () => {
    if (!searchGrChallan.trim()) return;
    const found = grs.find(g => g.challan.toLowerCase() === searchGrChallan.toLowerCase().trim());
    if (found) {
      const index = grs.findIndex(g => g.id === found.id);
      setCurrentGrIndex(index);
      setGrFormData({
        ...found,
        ref_challan: found.ref_challan || found.note || ''
      });
      setSearchGrChallan('');
    } else {
      alert('GR not found');
    }
  };

  // Load purchase by index
  const loadPurchase = (index) => {
    if (index >= 0 && index < purchases.length) {
      setCurrentIndex(index);
      setFormData(purchases[index]);
      setEditingId(purchases[index].id);
    }
  };

  // Load GR by index
  const loadGR = (index) => {
    if (index >= 0 && index < grs.length) {
      setCurrentGrIndex(index);
      const gr = grs[index];
      setGrFormData({
        ...gr,
        ref_challan: gr.ref_challan || gr.note || ''
      });
    }
  };

  const savePurchase = async () => {
    try {
      let saved;
      if (editingId) {
        const res = await axios.put(`${API}/co-purchases/${editingId}`, formData);
        saved = res.data;
        setEditingId(null);
      } else {
        const res = await axios.post(`${API}/co-purchases`, formData);
        saved = res.data;
      }
      loadData();
      resetForm();
      alert('Purchase saved successfully!');
      // Auto-open the barcode print sheet for the saved bill
      if (saved && (saved.items || []).some(it => (it.barcodes || []).length > 0)) {
        setViewerPurchase(saved);
        setViewerAutoPrint(true);
        setViewerOpen(true);
      }
    } catch (err) {
      alert('Error saving purchase');
    }
  };

  const saveGR = async () => {
    try {
      const grData = {
        ...grFormData,
        note: grFormData.ref_challan, // Store ref_challan as note for backward compatibility
      };
      
      if (currentGrIndex >= 0 && grs[currentGrIndex]) {
        await axios.put(`${API}/co-grs/${grs[currentGrIndex].id}`, grData);
      } else {
        await axios.post(`${API}/co-grs`, grData);
      }
      loadData();
      resetGRForm();
      alert('GR saved successfully!');
    } catch (err) {
      alert('Error saving GR');
    }
  };

  const savePayment = async () => {
    try {
      const paymentData = {
        ...paymentForm,
        type: 'co_payment',
        invoice_no: paymentForm.challan,
        invoice_date: paymentForm.challan_date
      };
      await axios.post(`${API}/payments`, paymentData);
      loadData();
      resetPaymentForm();
      alert('Payment saved successfully!');
    } catch (err) {
      alert('Error saving payment');
    }
  };

  const updatePayment = async () => {
    if (!editingPaymentId) return;
    try {
      const paymentData = {
        ...paymentForm,
        type: 'co_payment',
        invoice_no: paymentForm.challan,
        invoice_date: paymentForm.challan_date,
      };
      await axios.put(`${API}/payments/${editingPaymentId}`, paymentData);
      await loadData();
      resetPaymentForm();
      alert('Payment updated successfully!');
    } catch (err) {
      alert('Error updating payment');
    }
  };

  const deletePayment = async () => {
    if (!editingPaymentId) return;
    if (!window.confirm('Delete this payment record? The purchase will become unpaid.')) return;
    try {
      await axios.delete(`${API}/payments/${editingPaymentId}`);
      await loadData();
      resetPaymentForm();
      alert('Payment deleted successfully!');
    } catch (err) {
      alert('Error deleting payment');
    }
  };

  const resetForm = () => {
    setFormData({
      supplier: '', challan: '', date: '', items: [], total_qty: 0,
      final_amount: 0, discount: 0, payment_status: 'Pending', payment_date: '', payment_mode: ''
    });
    setCurrentIndex(-1);
    setEditingId(null);
  };

  const resetGRForm = () => {
    setGrFormData({
      supplier: '', challan: '', date: '', ref_challan: '', items: [], total_qty: 0,
      final_amount: 0, discount: 0
    });
    setCurrentGrIndex(-1);
  };

  const resetPaymentForm = () => {
    setPaymentForm({
      supplier: '', challan: '', challan_date: '', amount: 0, payment_date: '', payment_mode: '', reference: ''
    });
    setEditingPaymentId(null);
  };

  // Get GR amount for a challan
  const getGRAmount = (purchase) => {
    const relatedGRs = grs.filter(g => 
      g.supplier === purchase.supplier && 
      (g.ref_challan === purchase.challan || g.note === purchase.challan)
    );
    return relatedGRs.reduce((sum, g) => sum + (g.final_amount - (g.discount || 0)), 0);
  };

  // Check if purchase is paid
  const isPurchasePaid = (purchase) => {
    const coPayments = payments.filter(p => 
      p.supplier === purchase.supplier && 
      (p.invoice_no === purchase.challan || p.challan === purchase.challan)
    );
    const paidAmount = coPayments.reduce((sum, p) => sum + p.amount, 0);
    const grAmount = getGRAmount(purchase);
    const finalAmount = (purchase.final_amount - purchase.discount) - grAmount;
    return paidAmount >= finalAmount && finalAmount > 0;
  };

  // Get payment details for a purchase
  const getPaymentDetails = (purchase) => {
    return payments.find(p => 
      p.supplier === purchase.supplier && 
      (p.invoice_no === purchase.challan || p.challan === purchase.challan)
    );
  };

  // View purchase entry
  const viewPurchaseEntry = (purchase) => {
    const index = purchases.findIndex(p => p.id === purchase.id);
    setCurrentIndex(index);
    setFormData(purchase);
    setEditingId(purchase.id);
    setActiveTab('entry');
  };

  // View payment details
  const viewPaymentDetails = (purchase) => {
    const payment = getPaymentDetails(purchase);
    if (payment) {
      setPaymentForm({
        supplier: payment.supplier,
        challan: payment.invoice_no || payment.challan,
        challan_date: payment.invoice_date || payment.challan_date,
        amount: payment.amount,
        payment_date: payment.payment_date,
        payment_mode: payment.payment_mode,
        reference: payment.reference || ''
      });
      setEditingPaymentId(payment.id || null);
    } else {
      setEditingPaymentId(null);
    }
    setActiveTab('payment');
  };

  // Pay purchase entry
  const payPurchaseEntry = (purchase) => {
    const grAmount = getGRAmount(purchase);
    const finalAmount = (purchase.final_amount - purchase.discount) - grAmount;
    const existingPayments = payments.filter(p => 
      p.supplier === purchase.supplier && 
      (p.invoice_no === purchase.challan || p.challan === purchase.challan)
    );
    const paidAmount = existingPayments.reduce((sum, p) => sum + p.amount, 0);
    const balanceDue = finalAmount - paidAmount;
    
    setPaymentForm({
      supplier: purchase.supplier,
      challan: purchase.challan,
      challan_date: purchase.date,
      amount: balanceDue > 0 ? balanceDue : finalAmount,
      payment_date: new Date().toISOString().split('T')[0],
      payment_mode: '',
      reference: ''
    });
    setEditingPaymentId(null);
    setActiveTab('payment');
  };

  // Delete current purchase entry
  const deleteCurrentPurchase = async () => {
    if (currentIndex < 0 || !purchases[currentIndex]) {
      alert('No purchase selected to delete');
      return;
    }
    if (window.confirm('Are you sure you want to delete this purchase entry?')) {
      try {
        await axios.delete(`${API}/co-purchases/${purchases[currentIndex].id}`);
        loadData();
        resetForm();
        alert('Purchase deleted successfully!');
      } catch (err) {
        alert('Error deleting purchase');
      }
    }
  };

  // Delete current GR entry
  const deleteCurrentGR = async () => {
    if (currentGrIndex < 0 || !grs[currentGrIndex]) {
      alert('No GR selected to delete');
      return;
    }
    if (window.confirm('Are you sure you want to delete this GR entry?')) {
      try {
        await axios.delete(`${API}/co-grs/${grs[currentGrIndex].id}`);
        loadData();
        resetGRForm();
        alert('GR deleted successfully!');
      } catch (err) {
        alert('Error deleting GR');
      }
    }
  };

  const deletePurchase = async (id) => {
    if (window.confirm('Delete this purchase?')) {
      await axios.delete(`${API}/co-purchases/${id}`);
      loadData();
    }
  };

  // Delete CO purchase from Reports row — also deletes related GRs and payments (works for paid entries too)
  const deletePurchaseFromReports = async (purchase) => {
    const relatedGRs = grs.filter(g =>
      g.supplier === purchase.supplier &&
      (g.ref_challan === purchase.challan || g.note === purchase.challan)
    );
    const relatedPayments = payments.filter(p =>
      p.supplier === purchase.supplier &&
      (p.invoice_no === purchase.challan || p.challan === purchase.challan)
    );
    const parts = [];
    if (relatedGRs.length) parts.push(`${relatedGRs.length} GR entry(ies)`);
    if (relatedPayments.length) parts.push(`${relatedPayments.length} payment(s)`);
    const extra = parts.length ? `\nThis will also delete: ${parts.join(' and ')}.` : '';
    if (!window.confirm(`Delete this CO purchase entry?${extra}\nThis cannot be undone.`)) return;
    try {
      await Promise.all(relatedGRs.map(g => axios.delete(`${API}/co-grs/${g.id}`)));
      await Promise.all(relatedPayments.map(p => axios.delete(`${API}/payments/${p.id}`)));
      await axios.delete(`${API}/co-purchases/${purchase.id}`);
      loadData();
      if (currentIndex >= 0 && purchases[currentIndex]?.id === purchase.id) resetForm();
      alert('CO Purchase deleted successfully!');
    } catch (err) {
      alert('Error deleting CO purchase');
    }
  };

  const getFilteredPurchases = () => {
    return purchases.filter(p => {
      if (supplierFilter && p.supplier !== supplierFilter) return false;
      if (dateFilter.from && p.date < dateFilter.from) return false;
      if (dateFilter.to && p.date > dateFilter.to) return false;
      return true;
    });
  };

  const getItemPerformance = () => {
    const itemStats = {};
    const inRange = (d) => {
      if (perfDateFilter.from && d < perfDateFilter.from) return false;
      if (perfDateFilter.to && d > perfDateFilter.to) return false;
      return true;
    };
    purchases.filter(p => inRange(p.date)).forEach(p => {
      p.items?.forEach(item => {
        if (!item.name) return;
        if (!itemStats[item.name]) itemStats[item.name] = { purchase: 0, gr: 0, amount: 0 };
        itemStats[item.name].purchase += item.qty;
        itemStats[item.name].amount += item.total;
      });
    });
    grs.filter(g => inRange(g.date)).forEach(g => {
      g.items?.forEach(item => {
        if (!item.name) return;
        if (!itemStats[item.name]) itemStats[item.name] = { purchase: 0, gr: 0, amount: 0 };
        itemStats[item.name].gr += item.qty;
      });
    });
    return itemStats;
  };

  return (
    <AppWrapper appId="co-purchase" onBack={onBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme}>
      {/* Tabs */}
      <div className={`flex flex-wrap gap-2 mb-6 p-2 rounded-xl ${tabBgClass}`}>
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-all ${activeTab === tab.id ? 'bg-green-500 text-white' : tabInactiveClass}`}
          >
            <tab.icon className="w-4 h-4" />
            {tab.name}
          </button>
        ))}
      </div>

      {/* Purchase Entry Tab */}
      {activeTab === 'entry' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <h2 className={`text-xl font-semibold mb-4 ${textClass}`}>
            {editingId ? 'Edit Purchase' : 'New Purchase Entry'}
          </h2>
          
          {/* Search Box */}
          <div className={`flex gap-2 mb-4 p-3 rounded-lg ${isDarkMode ? 'bg-slate-700/30' : 'bg-gray-100'}`}>
            <div className="flex-1">
              <label className={`block text-sm mb-1 ${labelClass}`}>Search by Challan No</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={searchChallan}
                  onChange={(e) => setSearchChallan(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && searchByChallan()}
                  placeholder="Enter Challan No to search..."
                  className={`flex-1 px-3 py-2 border rounded-lg ${inputClass}`}
                />
                <button 
                  onClick={searchByChallan}
                  className="px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600 flex items-center gap-2"
                >
                  <Search className="w-4 h-4" /> Search
                </button>
              </div>
            </div>
          </div>

          {/* Navigation */}
          <div className="flex gap-2 mb-4">
            <button onClick={() => loadPurchase(purchases.length - 1)} disabled={purchases.length === 0} className={`px-3 py-1 rounded disabled:opacity-50 ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}>Last</button>
            <button onClick={() => loadPurchase(Math.max(0, currentIndex - 1))} disabled={currentIndex <= 0} className={`px-3 py-1 rounded disabled:opacity-50 ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}><ChevronLeft className="w-4 h-4" /></button>
            <button onClick={() => loadPurchase(Math.min(purchases.length - 1, currentIndex + 1))} disabled={currentIndex >= purchases.length - 1} className={`px-3 py-1 rounded disabled:opacity-50 ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}><ChevronRight className="w-4 h-4" /></button>
            <span className={`ml-2 ${labelClass}`}>{currentIndex >= 0 ? `Record ${currentIndex + 1} of ${purchases.length}` : 'New Entry'}</span>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Supplier</label>
              <select
                value={formData.supplier}
                onChange={(e) => setFormData(prev => ({ ...prev, supplier: e.target.value }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              >
                <option value="">Select Supplier</option>
                {suppliers.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Challan No</label>
              <input
                type="text"
                value={formData.challan}
                onChange={(e) => setFormData(prev => ({ ...prev, challan: e.target.value }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Date</label>
              <input
                type="date"
                value={formData.date}
                onChange={(e) => setFormData(prev => ({ ...prev, date: e.target.value }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Discount (₹)</label>
              <input
                type="number"
                value={formData.discount}
                onChange={(e) => setFormData(prev => ({ ...prev, discount: parseFloat(e.target.value) || 0 }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
          </div>

          {/* Line Items - detailed wizard */}
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <label className={`text-sm font-medium ${labelClass}`}>
                Items
                <span className={`ml-2 inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${isDarkMode ? 'bg-green-500/20 text-green-300' : 'bg-green-100 text-green-700'}`} data-testid="co-total-pieces">
                  {formData.items.reduce((s, it) => s + (parseInt(it.qty) || 0), 0)} piece(s)
                </span>
              </label>
              <button
                onClick={() => { setWizardInitial(null); setWizardEditIndex(-1); setWizardOpen(true); }}
                className="px-3 py-1.5 bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 text-white text-sm rounded-lg flex items-center gap-1 shadow-md"
                data-testid="co-add-item-btn"
              >
                <Plus className="w-4 h-4" /> Add Item
              </button>
            </div>
            {formData.items.length === 0 && (
              <div className={`text-center py-4 rounded-lg border border-dashed text-sm ${isDarkMode ? 'border-slate-600 text-slate-400' : 'border-gray-300 text-gray-500'}`}>
                No items yet. Click "Add Item" to open the wizard.
              </div>
            )}
            {formData.items.map((it, idx) => {
              const sizesStr = it.sizes && Object.keys(it.sizes).length
                ? Object.entries(it.sizes).filter(([, q]) => q > 0).map(([s, q]) => `${s}:${q}`).join(', ')
                : '';
              const isDetailed = !!(it.fit || it.brand || it.colour || it.purchase_price || sizesStr);
              return (
                <div key={idx} className={`mb-2 p-3 rounded-lg border flex items-start justify-between gap-3 ${isDarkMode ? 'bg-slate-700/40 border-slate-600' : 'bg-gray-50 border-gray-200'}`}>
                  <div className="flex-1 min-w-0">
                    <div className={`font-semibold ${textClass}`}>
                      {it.name || '(no item)'} <span className={`text-xs font-normal ${labelClass}`}>× {it.qty || 0}</span>
                    </div>
                    {isDetailed ? (
                      <div className={`text-xs mt-1 ${labelClass}`}>
                        {[it.brand, it.fit, it.colour].filter(Boolean).join(' • ')}
                        {sizesStr && <> • Sizes: <span className={textClass}>{sizesStr}</span></>}
                        {it.selling_price > 0 && <> • Sell: ₹{it.selling_price}{it.selling_discount > 0 && <> (− ₹{it.selling_discount})</>}</>}
                      </div>
                    ) : (
                      <div className={`text-xs mt-1 ${labelClass}`}>Rate: ₹{it.rate || 0} • Total: ₹{(it.total || 0).toFixed(2)}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {isDetailed && (
                      <button
                        onClick={() => { setWizardInitial({ item: it.name, qty: it.qty, fit: it.fit, brand: it.brand, colour: it.colour, purchase_price: it.purchase_price, purchase_discount: it.purchase_discount, cgst: it.cgst, sgst: it.sgst, igst: it.igst, selling_price: it.selling_price, selling_discount: it.selling_discount, size_type: it.size_type, sizes: it.sizes }); setWizardEditIndex(idx); setWizardOpen(true); }}
                        className={`p-2 rounded ${isDarkMode ? 'hover:bg-slate-600 text-slate-300' : 'hover:bg-gray-200 text-gray-600'}`}
                        title="Edit"
                      >
                        <Settings className="w-4 h-4" />
                      </button>
                    )}
                    <button onClick={() => removeLineItem(idx, 'purchase')} className="p-2 text-red-400 hover:bg-red-500/20 rounded" title="Remove">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Totals */}
          <div className={`grid grid-cols-2 md:grid-cols-4 gap-4 mb-4 p-4 rounded-lg ${isDarkMode ? 'bg-slate-700/30' : 'bg-gray-100'}`}>
            <div>
              <p className={`text-sm ${labelClass}`}>Total Qty</p>
              <p className={`text-xl font-bold ${textClass}`}>{formData.total_qty}</p>
            </div>
            <div>
              <p className={`text-sm ${labelClass}`}>Total Amount</p>
              <p className={`text-xl font-bold ${textClass}`}>₹{formData.final_amount.toFixed(2)}</p>
            </div>
            <div>
              <p className={`text-sm ${labelClass}`}>Discount</p>
              <p className="text-xl font-bold text-red-400">-₹{formData.discount.toFixed(2)}</p>
            </div>
            <div>
              <p className={`text-sm ${labelClass}`}>Net Amount</p>
              <p className="text-xl font-bold text-green-400">₹{(formData.final_amount - formData.discount).toFixed(2)}</p>
            </div>
          </div>

          <div className="flex gap-2">
            <button onClick={savePurchase} className="px-6 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600 flex items-center gap-2">
              <Save className="w-4 h-4" /> {editingId ? 'Update' : 'Save'}
            </button>
            <button onClick={resetForm} className={`px-6 py-2 rounded-lg ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}>Reset</button>
            {currentIndex >= 0 && (
              <button onClick={deleteCurrentPurchase} className="px-6 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 flex items-center gap-2">
                <Trash2 className="w-4 h-4" /> DEL
              </button>
            )}
          </div>
        </div>
      )}

      {/* Goods Return Tab */}
      {activeTab === 'gr' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <h2 className={`text-xl font-semibold mb-4 ${textClass}`}>Goods Return (GR)</h2>
          
          {/* Search Box */}
          <div className={`flex gap-2 mb-4 p-3 rounded-lg ${isDarkMode ? 'bg-slate-700/30' : 'bg-gray-100'}`}>
            <div className="flex-1">
              <label className={`block text-sm mb-1 ${labelClass}`}>Search by GR No</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={searchGrChallan}
                  onChange={(e) => setSearchGrChallan(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && searchGRByChallan()}
                  placeholder="Enter GR No to search..."
                  className={`flex-1 px-3 py-2 border rounded-lg ${inputClass}`}
                />
                <button 
                  onClick={searchGRByChallan}
                  className="px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600 flex items-center gap-2"
                >
                  <Search className="w-4 h-4" /> Search
                </button>
              </div>
            </div>
          </div>

          {/* Navigation */}
          <div className="flex gap-2 mb-4">
            <button onClick={() => loadGR(grs.length - 1)} disabled={grs.length === 0} className={`px-3 py-1 rounded disabled:opacity-50 ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}>Last</button>
            <button onClick={() => loadGR(Math.max(0, currentGrIndex - 1))} disabled={currentGrIndex <= 0} className={`px-3 py-1 rounded disabled:opacity-50 ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}><ChevronLeft className="w-4 h-4" /></button>
            <button onClick={() => loadGR(Math.min(grs.length - 1, currentGrIndex + 1))} disabled={currentGrIndex >= grs.length - 1} className={`px-3 py-1 rounded disabled:opacity-50 ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}><ChevronRight className="w-4 h-4" /></button>
            <span className={`ml-2 ${labelClass}`}>{currentGrIndex >= 0 ? `Record ${currentGrIndex + 1} of ${grs.length}` : 'New Entry'}</span>
            {highlightGrId && currentGrIndex >= 0 && grs[currentGrIndex]?.id === highlightGrId && (
              <span className="ml-3 px-3 py-1 rounded-full text-xs bg-emerald-500/20 text-emerald-400 border border-emerald-500/40" data-testid="copa-deeplink-highlight">
                ✓ Pushed from GR Entry — loaded here
              </span>
            )}
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Supplier</label>
              <select
                value={grFormData.supplier}
                onChange={(e) => setGrFormData(prev => ({ ...prev, supplier: e.target.value }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              >
                <option value="">Select Supplier</option>
                {suppliers.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>GR No</label>
              <input
                type="text"
                value={grFormData.challan}
                onChange={(e) => setGrFormData(prev => ({ ...prev, challan: e.target.value }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Date</label>
              <input
                type="date"
                value={grFormData.date}
                onChange={(e) => setGrFormData(prev => ({ ...prev, date: e.target.value }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Reference Challan</label>
              <select
                value={grFormData.ref_challan}
                onChange={(e) => setGrFormData(prev => ({ ...prev, ref_challan: e.target.value }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              >
                <option value="">Select Challan</option>
                {purchases.filter(p => !grFormData.supplier || p.supplier === grFormData.supplier).map(p => (
                  <option key={p.id} value={p.challan}>{p.challan} - {p.supplier}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Line Items - manual selection (no barcode scan) */}
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <label className={`text-sm font-medium ${labelClass}`}>Items</label>
              <button onClick={() => addLineItem('gr')} className="text-green-400 hover:text-green-300 text-sm flex items-center gap-1">
                <Plus className="w-4 h-4" /> Add Item
              </button>
            </div>
            
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className={`border-b ${tableHeaderClass}`}>
                    <th className="text-left py-2 px-2">Item</th>
                    <th className="text-left py-2 px-2">Description</th>
                    <th className="text-right py-2 px-2 w-20">Qty</th>
                    <th className="text-right py-2 px-2 w-24">Rate</th>
                    <th className="text-right py-2 px-2 w-24">Total</th>
                    <th className="w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {grFormData.items.map((item, idx) => (
                    <tr key={idx} className={`border-b ${tableRowClass}`}>
                      <td className="py-2 px-2">
                        <select value={item.name} onChange={(e) => updateLineItem(idx, 'name', e.target.value, 'gr')} className={`w-full px-2 py-1 border rounded text-sm ${inputClass}`}>
                          <option value="">Select</option>
                          {items.map(i => <option key={i.id} value={i.name}>{i.name}</option>)}
                        </select>
                      </td>
                      <td className="py-2 px-2">
                        <input type="text" value={item.description} onChange={(e) => updateLineItem(idx, 'description', e.target.value, 'gr')} className={`w-full px-2 py-1 border rounded text-sm ${inputClass}`} />
                      </td>
                      <td className="py-2 px-2">
                        <input type="number" value={item.qty} onChange={(e) => updateLineItem(idx, 'qty', e.target.value, 'gr')} className={`w-full px-2 py-1 border rounded text-sm text-right ${inputClass}`} />
                      </td>
                      <td className="py-2 px-2">
                        <input type="number" value={item.rate} onChange={(e) => updateLineItem(idx, 'rate', e.target.value, 'gr')} className={`w-full px-2 py-1 border rounded text-sm text-right ${inputClass}`} />
                      </td>
                      <td className={`py-2 px-2 text-right font-medium ${textClass}`}>₹{(item.total || 0).toFixed(2)}</td>
                      <td className="py-2 px-2">
                        <button onClick={() => removeLineItem(idx, 'gr')} className="p-1 text-red-400 hover:bg-red-500/20 rounded"><X className="w-4 h-4" /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Totals */}
          <div className={`grid grid-cols-2 md:grid-cols-4 gap-4 mb-4 p-4 rounded-lg ${isDarkMode ? 'bg-slate-700/30' : 'bg-gray-100'}`}>
            <div>
              <p className={`text-sm ${labelClass}`}>Total Qty</p>
              <p className={`text-xl font-bold ${textClass}`}>{grFormData.total_qty}</p>
            </div>
            <div>
              <p className={`text-sm ${labelClass}`}>Total Amount</p>
              <p className={`text-xl font-bold ${textClass}`}>₹{grFormData.final_amount.toFixed(2)}</p>
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Discount (₹)</label>
              <input
                type="number"
                step="0.01"
                value={grFormData.discount}
                onChange={(e) => setGrFormData(prev => ({ ...prev, discount: parseFloat(e.target.value) || 0 }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
                placeholder="Enter discount in ₹"
                data-testid="co-gr-discount-input"
              />
            </div>
            <div>
              <p className={`text-sm ${labelClass}`}>Net GR Amount</p>
              <p className="text-xl font-bold text-red-400">₹{(grFormData.final_amount - grFormData.discount).toFixed(2)}</p>
            </div>
          </div>

          <div className="flex gap-2">
            <button onClick={saveGR} className="px-6 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 flex items-center gap-2">
              <Save className="w-4 h-4" /> {currentGrIndex >= 0 ? 'Update GR' : 'Save GR'}
            </button>
            <button onClick={resetGRForm} className={`px-6 py-2 rounded-lg ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}>Reset</button>
            {currentGrIndex >= 0 && (
              <button onClick={deleteCurrentGR} className="px-6 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 flex items-center gap-2">
                <Trash2 className="w-4 h-4" /> DEL
              </button>
            )}
          </div>
        </div>
      )}

      {/* Payment Tab */}
      {activeTab === 'payment' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <h2 className={`text-xl font-semibold mb-4 ${textClass}`}>Payment Entry</h2>
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Supplier</label>
              <select
                value={paymentForm.supplier}
                onChange={(e) => setPaymentForm(prev => ({ ...prev, supplier: e.target.value }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              >
                <option value="">Select Supplier</option>
                {suppliers.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Challan No</label>
              <input
                type="text"
                value={paymentForm.challan}
                onChange={(e) => setPaymentForm(prev => ({ ...prev, challan: e.target.value }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Challan Date</label>
              <input
                type="date"
                value={paymentForm.challan_date}
                onChange={(e) => setPaymentForm(prev => ({ ...prev, challan_date: e.target.value }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Amount (₹)</label>
              <input
                type="number"
                value={paymentForm.amount}
                onChange={(e) => setPaymentForm(prev => ({ ...prev, amount: parseFloat(e.target.value) || 0 }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Payment Date</label>
              <input
                type="date"
                value={paymentForm.payment_date}
                onChange={(e) => setPaymentForm(prev => ({ ...prev, payment_date: e.target.value }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Payment Mode</label>
              <select
                value={paymentForm.payment_mode}
                onChange={(e) => setPaymentForm(prev => ({ ...prev, payment_mode: e.target.value }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              >
                <option value="">Select Mode</option>
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cheque">Cheque</option>
                <option value="UPI">UPI</option>
              </select>
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Reference</label>
              <input
                type="text"
                value={paymentForm.reference}
                onChange={(e) => setPaymentForm(prev => ({ ...prev, reference: e.target.value }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
          </div>

          <div className="flex gap-2">
            {editingPaymentId ? (
              <>
                <button onClick={updatePayment} data-testid="co-payment-update-btn" className="px-6 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 flex items-center gap-2">
                  <Save className="w-4 h-4" /> Update Payment
                </button>
                <button onClick={deletePayment} data-testid="co-payment-delete-btn" className="px-6 py-2 bg-rose-500 text-white rounded-lg hover:bg-rose-600 flex items-center gap-2">
                  <Trash2 className="w-4 h-4" /> Delete Payment
                </button>
                <button onClick={resetPaymentForm} data-testid="co-payment-cancel-btn" className={`px-6 py-2 rounded-lg ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}>Cancel</button>
              </>
            ) : (
              <>
                <button onClick={savePayment} data-testid="co-payment-save-btn" className="px-6 py-2 bg-purple-500 text-white rounded-lg hover:bg-purple-600 flex items-center gap-2">
                  <Save className="w-4 h-4" /> Save Payment
                </button>
                <button onClick={resetPaymentForm} className={`px-6 py-2 rounded-lg ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}>Reset</button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Reports Tab */}
      {activeTab === 'ledger' && <SupplierLedger kind="co" isDarkMode={isDarkMode} />}

      {activeTab === 'reports' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <h2 className={`text-xl font-semibold mb-4 ${textClass}`}>Purchase Reports</h2>
          
          {/* Filters */}
          <div className="flex flex-wrap gap-4 mb-6">
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>From</label>
              <input type="date" value={dateFilter.from} onChange={(e) => setDateFilter(prev => ({ ...prev, from: e.target.value }))} className={`px-3 py-2 border rounded-lg ${inputClass}`} />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>To</label>
              <input type="date" value={dateFilter.to} onChange={(e) => setDateFilter(prev => ({ ...prev, to: e.target.value }))} className={`px-3 py-2 border rounded-lg ${inputClass}`} />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Supplier</label>
              <select value={supplierFilter} onChange={(e) => setSupplierFilter(e.target.value)} className={`px-3 py-2 border rounded-lg ${inputClass}`}>
                <option value="">All</option>
                {suppliers.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
              </select>
            </div>
            {(() => {
              const filtered = getFilteredPurchases();
              const totalBills = filtered.length;
              const totalValue = filtered.reduce((sum, p) => {
                const grAmount = getGRAmount(p);
                const finalAmount = ((p.final_amount || 0) - (p.discount || 0)) - grAmount;
                return sum + finalAmount;
              }, 0);
              return (
                <>
                  <div className={`ml-auto flex flex-col justify-end px-4 py-2 rounded-lg border ${isDarkMode ? 'bg-blue-500/10 border-blue-500/30' : 'bg-blue-50 border-blue-200'}`} data-testid="co-purchase-total-bills-tile">
                    <span className={`text-xs ${labelClass}`}>Total Bills</span>
                    <span className={`text-lg font-bold ${isDarkMode ? 'text-blue-400' : 'text-blue-700'}`}>{totalBills}</span>
                  </div>
                  <div className={`flex flex-col justify-end px-4 py-2 rounded-lg border ${isDarkMode ? 'bg-green-500/10 border-green-500/30' : 'bg-green-50 border-green-200'}`} data-testid="co-purchase-total-value-tile">
                    <span className={`text-xs ${labelClass}`}>Total Purchase Value</span>
                    <span className={`text-lg font-bold ${isDarkMode ? 'text-green-400' : 'text-green-700'}`}>₹{totalValue.toFixed(2)}</span>
                  </div>
                </>
              );
            })()}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className={`border-b ${tableHeaderClass}`}>
                  <th className="text-left py-2 px-2">Supplier</th>
                  <th className="text-left py-2 px-2">Challan No</th>
                  <th className="text-right py-2 px-2">Challan Amount</th>
                  <th className="text-right py-2 px-2">Discount</th>
                  <th className="text-right py-2 px-2">GR Amount</th>
                  <th className="text-right py-2 px-2">Final Amount</th>
                  <th className="text-left py-2 px-2">Payment Date</th>
                  <th className="text-left py-2 px-2">Payment Mode</th>
                  <th className="text-center py-2 px-2">Payment Status</th>
                  <th className="text-center py-2 px-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {getFilteredPurchases().map(p => {
                  const grAmount = getGRAmount(p);
                  const finalAmount = (p.final_amount - p.discount) - grAmount;
                  const paid = isPurchasePaid(p);
                  const paymentDetails = getPaymentDetails(p);
                  
                  return (
                    <tr key={p.id} className={`border-b ${tableRowClass} ${paid ? (isDarkMode ? 'bg-green-500/10' : 'bg-green-50') : ''}`}>
                      <td className={`py-2 px-2 ${paid ? 'text-green-500' : textClass}`}>{p.supplier}</td>
                      <td className={`py-2 px-2 ${paid ? 'text-green-500' : textClass}`}>{p.challan}</td>
                      <td className={`text-right py-2 px-2 ${paid ? 'text-green-500' : textClass}`}>₹{p.final_amount.toFixed(2)}</td>
                      <td className={`text-right py-2 px-2 ${paid ? 'text-green-500' : textClass}`}>₹{p.discount.toFixed(2)}</td>
                      <td className={`text-right py-2 px-2 ${grAmount > 0 ? 'text-red-400' : paid ? 'text-green-500' : textClass}`}>₹{grAmount.toFixed(2)}</td>
                      <td className={`text-right py-2 px-2 font-bold ${paid ? 'text-green-500' : textClass}`}>₹{finalAmount.toFixed(2)}</td>
                      <td className={`py-2 px-2 ${paid ? 'text-green-500' : textClass}`}>{paymentDetails?.payment_date || '-'}</td>
                      <td className={`py-2 px-2 ${paid ? 'text-green-500' : textClass}`}>{paymentDetails?.payment_mode || '-'}</td>
                      <td className="text-center py-2 px-2">
                        <span className={`px-2 py-1 rounded text-xs font-medium ${paid ? 'bg-green-500/20 text-green-400' : 'bg-yellow-500/20 text-yellow-500'}`}>
                          {paid ? 'Paid' : 'Pending'}
                        </span>
                      </td>
                      <td className="text-center py-2 px-2">
                        <div className="flex items-center justify-center gap-1">
                          {paid ? (
                            <>
                              <button 
                                onClick={() => viewPaymentDetails(p)} 
                                className="px-2 py-1 bg-blue-500/20 text-blue-400 rounded hover:bg-blue-500/30 flex items-center gap-1 text-xs font-medium"
                                title="View Payment Details"
                              >
                                <Eye className="w-3 h-3" /> View
                              </button>
                              <button 
                                onClick={() => { setViewerPurchase(p); setViewerAutoPrint(false); setViewerOpen(true); }} 
                                className="px-2 py-1 bg-purple-500/20 text-purple-400 rounded hover:bg-purple-500/30 flex items-center gap-1 text-xs font-medium"
                                title="View Barcodes"
                                data-testid="co-view-barcode-paid"
                              >
                                <BarcodeIcon className="w-3 h-3" /> View Barcode
                              </button>
                              <button 
                                onClick={() => deletePurchaseFromReports(p)} 
                                className="px-2 py-1 bg-red-500/20 text-red-400 rounded hover:bg-red-500/30 flex items-center gap-1 text-xs font-medium"
                                title="Delete Entry"
                              >
                                <Trash2 className="w-3 h-3" /> Delete
                              </button>
                            </>
                          ) : (
                            <>
                              <button 
                                onClick={() => viewPurchaseEntry(p)} 
                                className="px-2 py-1 bg-blue-500/20 text-blue-400 rounded hover:bg-blue-500/30 flex items-center gap-1 text-xs font-medium"
                                title="View/Edit Entry"
                              >
                                <Eye className="w-3 h-3" /> View
                              </button>
                              <button 
                                onClick={() => { setViewerPurchase(p); setViewerAutoPrint(false); setViewerOpen(true); }} 
                                className="px-2 py-1 bg-purple-500/20 text-purple-400 rounded hover:bg-purple-500/30 flex items-center gap-1 text-xs font-medium"
                                title="View Barcodes"
                                data-testid="co-view-barcode"
                              >
                                <BarcodeIcon className="w-3 h-3" /> View Barcode
                              </button>
                              <button 
                                onClick={() => payPurchaseEntry(p)} 
                                className="px-2 py-1 bg-green-500/20 text-green-400 rounded hover:bg-green-500/30 flex items-center gap-1 text-xs font-medium"
                                title="Make Payment"
                              >
                                <CreditCard className="w-3 h-3" /> Pay
                              </button>
                              <button 
                                onClick={() => deletePurchaseFromReports(p)} 
                                className="px-2 py-1 bg-red-500/20 text-red-400 rounded hover:bg-red-500/30 flex items-center gap-1 text-xs font-medium"
                                title="Delete Entry"
                              >
                                <Trash2 className="w-3 h-3" /> Delete
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Performance Tab */}
      {activeTab === 'performance' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <h2 className={`text-xl font-semibold mb-4 ${textClass}`}>Item Performance</h2>

          {/* From/To Date Filter */}
          <div className="flex flex-wrap gap-4 mb-6">
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>From Date</label>
              <input
                type="date"
                value={perfDateFilter.from}
                onChange={(e) => setPerfDateFilter(prev => ({ ...prev, from: e.target.value }))}
                className={`px-3 py-2 border rounded-lg ${inputClass}`}
                data-testid="co-perf-date-from"
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>To Date</label>
              <input
                type="date"
                value={perfDateFilter.to}
                onChange={(e) => setPerfDateFilter(prev => ({ ...prev, to: e.target.value }))}
                className={`px-3 py-2 border rounded-lg ${inputClass}`}
                data-testid="co-perf-date-to"
              />
            </div>
            {(perfDateFilter.from || perfDateFilter.to) && (
              <div className="flex items-end">
                <button
                  onClick={() => setPerfDateFilter({ from: '', to: '' })}
                  className={`px-3 py-2 rounded-lg text-sm ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {(() => {
            const inRange = (d) => {
              if (perfDateFilter.from && d < perfDateFilter.from) return false;
              if (perfDateFilter.to && d > perfDateFilter.to) return false;
              return true;
            };
            const filteredPurchases = purchases.filter(p => inRange(p.date));
            const filteredGrs = grs.filter(g => inRange(g.date));
            const totalPurchaseAmt = filteredPurchases.reduce((sum, p) => sum + (p.final_amount || 0) - (p.discount || 0), 0);
            const totalGrAmt = filteredGrs.reduce((sum, g) => sum + (g.final_amount || 0), 0);

            return (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                <div className={`rounded-lg p-4 ${isDarkMode ? 'bg-slate-700/50' : 'bg-gray-100'}`}>
                  <p className={`text-sm mb-2 ${labelClass}`}>Total Purchase Amount</p>
                  <p className="text-3xl font-bold text-green-400">₹{totalPurchaseAmt.toFixed(2)}</p>
                </div>
                <div className={`rounded-lg p-4 ${isDarkMode ? 'bg-slate-700/50' : 'bg-gray-100'}`}>
                  <p className={`text-sm mb-2 ${labelClass}`}>Total GR Amount</p>
                  <p className="text-3xl font-bold text-red-400">₹{totalGrAmt.toFixed(2)}</p>
                </div>
              </div>
            );
          })()}

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className={`border-b ${tableHeaderClass}`}>
                  <th className="text-left py-2 px-3">Item</th>
                  <th className="text-right py-2 px-3">Purchase Qty</th>
                  <th className="text-right py-2 px-3">GR Qty</th>
                  <th className="text-right py-2 px-3">Net Qty</th>
                  <th className="text-right py-2 px-3">Total Amount</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(getItemPerformance()).map(([item, data]) => (
                  <tr key={item} className={`border-b ${tableRowClass}`}>
                    <td className={`py-2 px-3 ${textClass}`}>{item}</td>
                    <td className="text-right py-2 px-3 text-green-400">{data.purchase}</td>
                    <td className="text-right py-2 px-3 text-red-400">{data.gr}</td>
                    <td className={`text-right py-2 px-3 font-bold ${textClass}`}>{data.purchase - data.gr}</td>
                    <td className={`text-right py-2 px-3 ${textClass}`}>₹{data.amount.toFixed(2)}</td>
                  </tr>
                ))}
                {Object.keys(getItemPerformance()).length === 0 && (
                  <tr>
                    <td colSpan={5} className={`py-6 text-center ${labelClass}`}>No records found for the selected date range.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Master Data Tab */}
      {activeTab === 'master' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Suppliers */}
          <div className={`rounded-xl p-6 border ${cardClass}`}>
            <h2 className={`text-xl font-semibold mb-4 ${textClass}`}>Suppliers</h2>
            <div className="flex gap-2 mb-4">
              <input
                type="text"
                value={newSupplier}
                onChange={(e) => setNewSupplier(e.target.value)}
                placeholder="Supplier Name"
                className={`flex-1 px-3 py-2 border rounded-lg ${inputClass}`}
              />
              <button
                onClick={async () => {
                  if (!newSupplier) return;
                  await axios.post(`${API}/co-suppliers`, { name: newSupplier, contact: '', gst: '' });
                  loadData();
                  setNewSupplier('');
                }}
                className="px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600"
              >
                <Plus className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {suppliers.map(s => (
                <div key={s.id} className={`flex items-center justify-between p-3 rounded-lg ${isDarkMode ? 'bg-slate-700/50' : 'bg-gray-100'}`}>
                  <p className={textClass}>{s.name}</p>
                  <button onClick={async () => { await axios.delete(`${API}/co-suppliers/${s.id}`); loadData(); }} className="p-1 text-red-400 hover:bg-red-500/20 rounded">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Items */}
          <div className={`rounded-xl p-6 border ${cardClass}`}>
            <h2 className={`text-xl font-semibold mb-4 ${textClass}`}>Items</h2>
            <div className="flex gap-2 mb-4">
              <input
                type="text"
                value={newItem}
                onChange={(e) => setNewItem(e.target.value)}
                placeholder="Item Name"
                className={`flex-1 px-3 py-2 border rounded-lg ${inputClass}`}
              />
              <button
                onClick={async () => {
                  if (!newItem) return;
                  await axios.post(`${API}/items`, { name: newItem });
                  loadData();
                  setNewItem('');
                }}
                className="px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600"
              >
                <Plus className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {items.map(i => (
                <div key={i.id} className={`flex items-center justify-between p-3 rounded-lg ${isDarkMode ? 'bg-slate-700/50' : 'bg-gray-100'}`}>
                  <p className={textClass}>{i.name}</p>
                  <button onClick={async () => { await axios.delete(`${API}/items/${i.id}`); loadData(); }} className="p-1 text-red-400 hover:bg-red-500/20 rounded">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      {/* Add Item Wizard Modal */}
      <AddItemWizard
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onSave={(ri) => {
          // Persist any newly-typed Fit / Brand / Colour so they show up as
          // dropdown suggestions on this device AND on other devices at the
          // very next boot (via `masters` in app-settings). This is called
          // on every Add-Item — no need to wait for invoice save.
          recordMasters({ brand: ri.brand, fit: ri.fit, colour: ri.colour });
          // CO Purchase: Total Amount displays GROSS (before discount).
          // Per-piece `rate` is the purchase price (pp). Line `total` = qty * pp.
          // The form-level `discount` aggregates pp·pd·qty/100 across lines so
          // Net Amount = Total Amount − Discount stays accurate.
          const pp = parseFloat(ri.purchase_price) || 0;
          const pd = parseFloat(ri.purchase_discount) || 0;
          const qty = parseInt(ri.qty) || 0;
          const rate = pp;
          const total = qty * pp;
          const lineItem = {
            name: ri.item, description: '', qty, rate, total,
            fit: ri.fit, brand: ri.brand, colour: ri.colour,
            purchase_price: pp, purchase_discount: pd,
            cgst: ri.cgst, sgst: ri.sgst, igst: ri.igst,
            selling_price: ri.selling_price, selling_discount: ri.selling_discount,
            size_type: ri.size_type, sizes: ri.sizes,
          };
          const computeAggregates = (its) => {
            const totalQty = its.reduce((s, i) => s + (parseInt(i.qty) || 0), 0);
            const finalAmt = its.reduce((s, i) => s + (i.total || 0), 0);
            const discountTotal = its.reduce((s, i) => {
              const ipp = parseFloat(i.purchase_price) || 0;
              const ipd = parseFloat(i.purchase_discount) || 0;
              const iqty = parseInt(i.qty) || 0;
              return s + (ipp * ipd * iqty) / 100;
            }, 0);
            return { total_qty: totalQty, final_amount: finalAmt, discount: discountTotal };
          };
          if (wizardEditIndex >= 0) {
            setFormData(prev => {
              const its = [...prev.items];
              its[wizardEditIndex] = lineItem;
              return { ...prev, items: its, ...computeAggregates(its) };
            });
          } else {
            setFormData(prev => {
              // Merge into an existing line if the SKU signature matches (name +
              // brand + fit + colour + selling_price). Same intent as the
              // Purchase tab's mergeOrAppendRefItem helper but adapted for
              // CO items which use `name` instead of `item`.
              const norm = (v) => String(v || '').trim().toLowerCase();
              const skuKey = (x) => [norm(x.name || x.item), norm(x.brand), norm(x.fit), norm(x.colour || x.color), Number(x.selling_price || 0)].join('|');
              const newKey = skuKey(lineItem);
              const newCodes = new Set((lineItem.barcodes || []).map(b => (b.code || '').trim()).filter(Boolean));
              const matchIdx = (prev.items || []).findIndex((x) => {
                if (skuKey(x) === newKey) return true;
                const xCodes = new Set((x.barcodes || []).map(b => (b.code || '').trim()).filter(Boolean));
                for (const c of newCodes) if (xCodes.has(c)) return true;
                return false;
              });
              let its;
              if (matchIdx < 0) {
                its = [...(prev.items || []), lineItem];
              } else {
                const t = { ...prev.items[matchIdx] };
                const mergedSizes = { ...(t.sizes || {}) };
                Object.entries(lineItem.sizes || {}).forEach(([sz, q]) => {
                  mergedSizes[sz] = (Number(mergedSizes[sz] || 0)) + (Number(q) || 0);
                });
                const mergedQty = Object.values(mergedSizes).reduce((s, q) => s + (Number(q) || 0), 0)
                  || ((Number(t.qty) || 0) + (Number(lineItem.qty) || 0));
                const codeMap = new Map();
                [...(t.barcodes || []), ...(lineItem.barcodes || [])].forEach((b) => {
                  const c = (b.code || '').trim();
                  if (c && !codeMap.has(c)) codeMap.set(c, b);
                });
                const merged = {
                  ...t,
                  sizes: mergedSizes,
                  qty: mergedQty,
                  total: mergedQty * (Number(t.rate) || Number(t.purchase_price) || 0),
                  barcodes: Array.from(codeMap.values()),
                };
                its = [...prev.items];
                its[matchIdx] = merged;
                setTimeout(() => alert(`Merged into existing line "${merged.name}" — qty is now ${mergedQty}.`), 0);
              }
              return { ...prev, items: its, ...computeAggregates(its) };
            });
          }
          setWizardOpen(false);
        }}
        itemOptions={items}
        brandOptions={wizBrandOptions}
        fitOptions={wizFitOptions}
        colourOptions={wizColourOptions}
        isDarkMode={isDarkMode}
        initial={wizardInitial}
        purchaseDiscountUnit="%"
        showGstFields={false}
      />

      {/* Barcode Viewer Modal */}
      <BarcodeViewer
        open={viewerOpen}
        onClose={() => { setViewerOpen(false); setViewerAutoPrint(false); }}
        purchase={viewerPurchase}
        source="co_purchase"
        isDarkMode={isDarkMode}
        autoPrint={viewerAutoPrint}
      />
    </AppWrapper>
  );
};

export default COPurchaseApp;
