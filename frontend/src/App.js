import React, { useState, useEffect, useCallback } from 'react';
import AlertCenter from './components/AlertCenter';
import AppLock from './components/AppLock';
import SupplierLedger from './components/SupplierLedger';
import { flushSync } from 'react-dom';
import './App.css';
import axios from 'axios';
import { assetUrl } from './utils/assets';
import { Toaster, toast } from 'sonner';
import { Tag, 
  Lock, LogOut, Download, Upload, Trash2, Database, ShoppingCart, 
  Package, Calendar, Users, BarChart3, FileText, Settings, Home,
  Plus, Save, X, ChevronLeft, ChevronRight, Search, Filter,
  DollarSign, TrendingUp, AlertCircle, CheckCircle, Sparkles,
  Building2, Receipt, CreditCard, Boxes, UserCog, Clock, Wallet, Eye,
  Sun, Moon, Barcode as BarcodeIcon
  // eslint-disable-next-line no-unused-vars
} from 'lucide-react';
import { Chart as ChartJS, ArcElement, Tooltip, Legend, CategoryScale, LinearScale, BarElement, Title } from 'chart.js';
import { Pie, Bar } from 'react-chartjs-2';
// ResolutionPicker is no longer rendered inside AppShell (it used to sit
// beside the theme toggle on every app's top bar and cluttered the UI).
// It's now exclusively controlled from Settings → System → Screen
// Resolution. SettingsApp imports the RESOLUTIONS list directly from
// ../components/ResolutionPicker.
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import { exportStyledExcel } from './utils/exportUtils';
import AddItemWizard from './components/AddItemWizard';
import BarcodeViewer from './components/BarcodeViewer';
import GlobalSearch from './components/GlobalSearch';
import ConfirmDialogHost, { confirmAction } from './components/ConfirmDialog';
import { loadSettingsFromServer, useSettings, recordMasters } from './utils/settings';

ChartJS.register(ArcElement, Tooltip, Legend, CategoryScale, LinearScale, BarElement, Title);

// Desktop-first backend URL resolver. When running inside Electron, the
// preload script injects `window.APP_CONFIG.backendUrl = "http://127.0.0.1:<port>"`
// BEFORE the React bundle runs, so we prefer that. In a plain browser build
// we fall back to the CRA build-time value baked from REACT_APP_BACKEND_URL.
// This is what fixes the "blank login screen" the shopkeeper hit on the
// first Windows install — the packaged bundle used to still point at the
// cloud URL, so with no internet the login POST never resolved.
const BACKEND_URL =
  (typeof window !== 'undefined' && window.APP_CONFIG && window.APP_CONFIG.backendUrl) ||
  process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

// App Navigation Items
const APPS = [
  { id: 'purchase', name: 'Purchase App (GST)', icon: ShoppingCart, color: 'from-blue-500 to-blue-600' },
  { id: 'co-purchase', name: 'CO Purchase App', icon: Package, color: 'from-green-500 to-green-600' },
  { id: 'daily', name: 'Daily Business', icon: Calendar, color: 'from-purple-500 to-purple-600' },
  { id: 'employee', name: 'Employee & Salary', icon: Users, color: 'from-orange-500 to-orange-600' },
  { id: 'gr-entry', name: 'GR Entry', icon: Receipt, color: 'from-teal-500 to-teal-600' },
  { id: 'billing', name: 'Billing App', icon: Receipt, color: 'from-pink-500 to-rose-600' },
  { id: 'stockreport', name: 'Stock Report', icon: Package, color: 'from-indigo-500 to-purple-600' },
  { id: 'gst-filing', name: 'GST Filing', icon: Receipt, color: 'from-emerald-500 to-teal-600' },
  { id: 'performance', name: 'Performance', icon: TrendingUp, color: 'from-fuchsia-500 to-violet-600' },
  { id: 'reminders', name: 'Reminders', icon: Calendar, color: 'from-amber-500 to-orange-600' },
  { id: 'calendar', name: 'Calendar', icon: Calendar, color: 'from-rose-500 to-orange-600' },
  { id: 'sale', name: 'Sale', icon: Tag, color: 'from-red-500 to-rose-600' },
  { id: 'carry', name: 'Carryforward Stock', icon: Package, color: 'from-teal-500 to-emerald-700' },
  { id: 'settings', name: 'Settings', icon: Settings, color: 'from-slate-500 to-slate-700' },
];

// ==================== LOGIN SCREEN ====================
const LoginScreen = ({ onLogin, isDarkMode }) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axios.post(`${API}/auth/login`, { password });
      if (res.data.success) {
        onLogin(res.data.role || 'admin');
      } else {
        setError('Invalid password');
      }
    } catch (err) {
      setError('Login failed. Please try again.');
    }
    setLoading(false);
  };

  return (
    <div className="h-screen flex flex-col hub-bg">
      <TopStrip />
      <div className="flex-1 min-h-0 overflow-auto flex items-center justify-center p-4">
      <div className="rs-login-card bg-white rounded-2xl p-8 w-full max-w-md border-2 border-slate-300 shadow-[0_20px_50px_-12px_rgba(15,23,42,0.35)]">
        <div className="text-center mb-8">
          <img
            src={assetUrl('/rs-logo.png')}
            alt="R&S Solutions Partners"
            className="h-28 w-auto mx-auto mb-5 select-none"
            draggable={false}
          />
          <h1 className="font-brand text-slate-900 text-4xl font-extrabold tracking-[0.18em] mb-2">RETAIL SOLUTION</h1>
          <p className="text-slate-600 text-[11px] uppercase tracking-[0.32em] font-semibold">Business Management System</p>
        </div>
        
        <div className="space-y-4">
          <div>
            <label className="block text-slate-700 text-sm font-medium mb-2">
              <Lock className="w-4 h-4 inline mr-2" />
              Hub Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && handleLogin()}
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
              placeholder="Enter password"
              data-testid="login-password-input"
            />
          </div>
          
          {error && (
            <div className="flex items-center gap-2 text-rose-700 text-sm bg-rose-50 border border-rose-100 p-3 rounded-lg">
              <AlertCircle className="w-4 h-4" />
              {error}
            </div>
          )}
          
          <button
            onClick={handleLogin}
            disabled={loading}
            className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-700 text-white font-semibold rounded-xl hover:from-blue-700 hover:to-indigo-800 transition-all disabled:opacity-50 shadow-md"
            data-testid="login-submit-btn"
          >
            {loading ? 'Logging in...' : 'Enter Hub'}
          </button>
        </div>
      </div>
      </div>
    </div>
  );
};

// ==================== MAIN DASHBOARD ====================
const Dashboard = ({ onLogout, onSelectApp, isDarkMode, toggleTheme }) => {
  const [stats, setStats] = useState({ purchases: 0, employees: 0, dailyEntries: 0 });

  useEffect(() => {
    loadStats();
  }, []);

  const loadStats = async () => {
    try {
      const [purchases, employees, dailyEntries] = await Promise.all([
        axios.get(`${API}/purchases`),
        axios.get(`${API}/employees`),
        axios.get(`${API}/daily-entries`)
      ]);
      setStats({
        purchases: purchases.data.length,
        employees: employees.data.length,
        dailyEntries: dailyEntries.data.length
      });
    } catch (err) {
      console.error('Error loading stats:', err);
    }
  };

  const handleExportAll = async () => {
    try {
      const res = await axios.get(`${API}/export-all`);
      const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
      saveAs(blob, `retail_solutions_backup_${new Date().toISOString().split('T')[0]}.json`);
      toast.success('Backup downloaded');
    } catch (err) {
      toast.error('Export failed');
    }
  };

  const handleImport = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const data = JSON.parse(event.target.result);
        await axios.post(`${API}/import-all`, data);
        toast.success('Data imported successfully');
        loadStats();
      } catch (err) {
        toast.error('Import failed: ' + err.message);
      }
    };
    reader.readAsText(file);
  };

  const handleClearAll = async () => {
    const ok = await confirmAction({
      title: 'Clear all data?',
      message: 'This will wipe every record on the server. This cannot be undone.',
      confirmText: 'Yes, clear everything',
      danger: true,
    });
    if (!ok) return;
    try {
      await axios.post(`${API}/clear-all`);
      toast.success('All data cleared');
      loadStats();
    } catch (err) {
      toast.error('Clear failed');
    }
  };

  return (
    <div className={`h-screen flex flex-col ${isDarkMode ? 'hub-bg-dark' : 'hub-bg'}`}>
      <TopStrip isDarkMode={isDarkMode} />
      <div className="flex-1 min-h-0 overflow-auto p-6">
      <div className="w-full">
        {/* Header */}
        <div className="flex justify-between items-center mb-8">
          <div className="flex items-center gap-4">
            <img
              src={assetUrl('/rs-logo.png')}
              alt="R&S Solutions Partners"
              className="h-20 w-auto select-none"
              draggable={false}
              data-testid="hub-logo"
            />
            <div>
              <h1 className={`font-brand text-4xl font-extrabold tracking-[0.18em] ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>RETAIL SOLUTION</h1>
              <p className={`text-[10px] uppercase tracking-[0.32em] font-semibold mt-0.5 ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>Business Management Dashboard</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div
              className={`hidden md:flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer border ${isDarkMode ? 'bg-slate-800/60 border-slate-700 text-slate-300 hover:bg-slate-800' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'} transition-colors`}
              onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))}
              title="Open global search (Ctrl+K)"
              data-testid="dashboard-search-hint"
            >
              <Search className="w-4 h-4" />
              <span className="text-xs">Search anything…</span>
              <span className={`ml-2 text-[10px] px-1.5 py-0.5 rounded ${isDarkMode ? 'bg-slate-700 text-slate-300' : 'bg-slate-100 text-slate-600'}`}>
                Ctrl K
              </span>
            </div>
            <button
              onClick={onLogout}
              className="logout-3d group"
              data-testid="logout-btn"
              aria-label="Logout"
            >
              <span className="logout-3d-shadow" aria-hidden="true" />
              <span className="logout-3d-edge" aria-hidden="true" />
              <span className="logout-3d-front">
                <LogOut className="w-4 h-4 transition-transform duration-300 group-hover:-translate-x-0.5" />
                <span>Logout</span>
              </span>
            </button>
          </div>
        </div>

        {/* Apps Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          {APPS.map((app) => (
            <button
              key={app.id}
              onClick={() => onSelectApp(app.id)}
              className={`group relative overflow-hidden p-6 rounded-2xl text-left transition-all duration-300 hover:-translate-y-1 ${isDarkMode ? `bg-gradient-to-br ${app.color} text-white shadow-lg hover:shadow-2xl` : 'bg-white text-slate-900 border border-slate-200 shadow-sm hover:shadow-xl hover:border-transparent'}`}
              data-testid={`app-${app.id}`}
            >
              {!isDarkMode && (
                <div className={`absolute -right-8 -top-8 w-32 h-32 rounded-full bg-gradient-to-br ${app.color} opacity-10 group-hover:opacity-20 transition-opacity`} />
              )}
              <div className={`${isDarkMode ? '' : `inline-flex items-center justify-center w-12 h-12 rounded-xl bg-gradient-to-br ${app.color} mb-4 shadow-md`}`}>
                <app.icon className={`${isDarkMode ? 'w-10 h-10 mb-4' : 'w-6 h-6 text-white'}`} />
              </div>
              <h3 className={`text-xl font-bold mb-1 ${isDarkMode ? '' : 'text-slate-900'}`}>{app.name}</h3>
              <p className={`text-sm ${isDarkMode ? 'text-white/70' : 'text-slate-500'}`}>Click to open</p>
            </button>
          ))}
        </div>
      </div>
      </div>
    </div>
  );
};

// ==================== APP WRAPPER ====================
// A narrow strip on top holds Home, app-specific extras (the Billing tab menu)
// and, in the desktop app, Minimize and Exit.
export const TopStrip = ({ onBack, isDarkMode, children = null }) => (
  <div className={`h-9 shrink-0 flex items-center gap-2 px-2 border-b ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-100 border-slate-200'}`}>
    {onBack && (
      <button onClick={onBack} title="Home" data-testid="back-to-dashboard"
        className="p-1.5 rounded-md bg-blue-600 text-white hover:bg-blue-700">
        <Home className="w-4 h-4" />
      </button>
    )}
    {children}
    {window.rsoln?.isDesktop && (
      <div className="ml-auto flex items-center gap-1">
        <button onClick={() => window.rsoln.minimize()} title="Minimize" data-testid="window-minimize"
          className={`px-3 py-1 rounded-md text-base font-bold leading-none ${isDarkMode ? 'text-slate-200 hover:bg-slate-700' : 'text-slate-700 hover:bg-slate-300'}`}>&#8211;</button>
        <button onClick={() => { if (window.confirm('Exit the application?')) window.rsoln.quit(); }} title="Exit" data-testid="window-exit"
          className={`px-3 py-1 rounded-md text-base font-bold leading-none hover:bg-red-600 hover:text-white ${isDarkMode ? 'text-slate-200' : 'text-slate-700'}`}>&#10005;</button>
      </div>
    )}
  </div>
);

const AppWrapper = ({ onBack, children, isDarkMode, extraControls = null }) => (
  <div className={`h-screen flex flex-col transition-colors duration-300 ${isDarkMode ? 'bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900' : 'bg-white'}`}>
    <TopStrip onBack={onBack} isDarkMode={isDarkMode}>{extraControls}</TopStrip>
    <div className="flex-1 min-h-0 px-2 py-2 overflow-auto">
      <div className="app-fill min-h-full flex flex-col">
        {children}
      </div>
    </div>
  </div>
);

// ==================== PURCHASE APP ====================
const PurchaseApp = ({ onBack, isDarkMode, toggleTheme, initialAction }) => {
  const [activeTab, setActiveTab] = useState('entry');
  const [highlightGrId, setHighlightGrId] = useState(null);
  const [highlightPurchaseId, setHighlightPurchaseId] = useState(null);
  const [highlightBarcode, setHighlightBarcode] = useState(null);
  const [suppliers, setSuppliers] = useState([]);
  const [items, setItems] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [grs, setGrs] = useState([]);
  const [payments, setPayments] = useState([]);
  const [roundOffs, setRoundOffs] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [currentGrIndex, setCurrentGrIndex] = useState(-1);
  const [formData, setFormData] = useState({
    supplier: '', invoice_no: '', invoice_date: '', gross: 0, discount: 0,
    cgst: 0, sgst: 0, igst: 0, gst_amount: 0, round_off: 0, net: 0, ref_items: []
  });
  const [grFormData, setGrFormData] = useState({
    supplier: '', invoice_no: '', invoice_date: '', ref_invoice: '', gross: 0, discount: 0,
    cgst: 0, sgst: 0, igst: 0, gst_amount: 0, round_off: 0, net: 0, ref_items: []
  });
  const [paymentForm, setPaymentForm] = useState({
    supplier: '', invoice_no: '', invoice_date: '', amount: 0, payment_date: '', payment_mode: '', reference: ''
  });
  // Tracks the existing payment id when the user opens a PAID invoice via
  // "View Payment Details". Null when the form is creating a fresh payment.
  const [editingPaymentId, setEditingPaymentId] = useState(null);
  const [newSupplier, setNewSupplier] = useState({ name: '', contact: '', gst: '' });
  const [newItem, setNewItem] = useState('');
  const [dateFilter, setDateFilter] = useState(() => {
    const today = new Date().toISOString().slice(0, 10);
    return { from: today, to: today };
  });
  const [supplierFilter, setSupplierFilter] = useState('');
  const [searchInvoice, setSearchInvoice] = useState('');
  const [searchGrInvoice, setSearchGrInvoice] = useState('');
  const [gstView, setGstView] = useState('purchase'); // 'purchase' | 'gr'
  const [gstDateFilter, setGstDateFilter] = useState({ from: '', to: '' });
  const [perfDateFilter, setPerfDateFilter] = useState({ from: '', to: '' });

  // ===== New: Add Item Wizard / Barcode Viewer / GR Scanner =====
  const [wizardOpen, setWizardOpen] = useState(false);

  // Build distinct Brand / Fit / Colour lists — union of values seen in every
  // saved purchase's `ref_items` and the persisted `masters` slice populated
  // by the wizard on Add-Item. This way freshly-typed values become dropdown
  // suggestions immediately (before invoice save) and on every other device
  // after the settings sync round-trips.
  const settings = useSettings();
  const [wizBrandOptions, wizFitOptions, wizColourOptions] = React.useMemo(() => {
    const brands = new Set();
    const fits = new Set();
    const colours = new Set();
    (purchases || []).forEach((p) => (p.ref_items || []).forEach((ri) => {
      if (ri.brand) brands.add(String(ri.brand).trim());
      if (ri.fit) fits.add(String(ri.fit).trim());
      const c = ri.colour || ri.color;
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
  const [wizardInitial, setWizardInitial] = useState(null);
  const [wizardEditIndex, setWizardEditIndex] = useState(-1);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerPurchase, setViewerPurchase] = useState(null);
  const [viewerAutoPrint, setViewerAutoPrint] = useState(false);

  // Dynamic theme classes
  const cardClass = isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-white border-gray-300 shadow-sm';
  const inputClass = isDarkMode ? 'bg-slate-700 border-slate-600 text-white' : 'bg-white border-gray-300 text-gray-900';
  const labelClass = isDarkMode ? 'text-slate-400' : 'text-gray-600';
  const textClass = isDarkMode ? 'text-white' : 'text-gray-900';
  const tabBgClass = isDarkMode ? 'bg-slate-800/50' : 'bg-gray-100';
  const tabInactiveClass = isDarkMode ? 'text-slate-400 hover:bg-slate-700' : 'text-gray-600 hover:bg-gray-200';
  const tableHeaderClass = isDarkMode ? 'text-slate-400 border-slate-700' : 'text-gray-600 border-gray-300';
  const tableRowClass = isDarkMode ? 'text-white border-slate-700/50 hover:bg-slate-700/30' : 'text-gray-900 border-gray-200 hover:bg-gray-50';

  const tabs = [
    { id: 'entry', name: 'Purchase Entry', icon: Plus },
    { id: 'gr', name: 'Goods Return', icon: Package },
    { id: 'payment', name: 'Payment', icon: CreditCard },
    { id: 'reports', name: 'Reports', icon: FileText },
    { id: 'ledger', name: 'Ledger', icon: FileText },
    { id: 'gst', name: 'GST Return', icon: Receipt },
    { id: 'performance', name: 'Performance', icon: BarChart3 },
    { id: 'master', name: 'Master Data', icon: Settings },
  ];

  useEffect(() => {
    loadData();
  }, []);

  // Handle a cross-app deep-link (e.g. from GR Entry "Open in Purchase App"
  // or from Global Search Ctrl+K jumping to an invoice / barcode / supplier).
  useEffect(() => {
    if (!initialAction) return;
    // 1) Legacy GR-Entry deep link — keep original behaviour.
    if (initialAction.highlightGrId) {
      if (initialAction.tab) setActiveTab(initialAction.tab);
      setHighlightGrId(initialAction.highlightGrId);
      const tryLoad = () => {
        const idx = grs.findIndex((g) => g.id === initialAction.highlightGrId);
        if (idx >= 0) { setCurrentGrIndex(idx); setGrFormData(grs[idx]); }
      };
      tryLoad();
      const t = setTimeout(tryLoad, 600);
      return () => clearTimeout(t);
    }
    // 2) Global Search: purchase invoice → reports tab, filter + highlight.
    if (initialAction.invoice_no) {
      setActiveTab('reports');
      // Widen the date filter so the target row is visible.
      setDateFilter({ from: '', to: '' });
      setSearchInvoice(initialAction.invoice_no);
      setHighlightPurchaseId(initialAction.id || null);
      return;
    }
    // 3) Global Search: barcode → reports tab, highlight that piece.
    if (initialAction.barcode) {
      setActiveTab('reports');
      setDateFilter({ from: '', to: '' });
      setSearchInvoice('');
      setHighlightPurchaseId(initialAction.id || null);
      setHighlightBarcode(initialAction.barcode);
      // Auto-open the barcode viewer once purchases are loaded.
      const tryOpenViewer = () => {
        const p = purchases.find((pp) => pp.id === initialAction.id) ||
                  purchases.find((pp) => (pp.ref_items || []).some((r) => (r.barcodes || []).some((b) => b.code === initialAction.barcode)));
        if (p) { setViewerPurchase(p); setViewerAutoPrint(false); setViewerOpen(true); }
      };
      tryOpenViewer();
      const t = setTimeout(tryOpenViewer, 600);
      return () => clearTimeout(t);
    }
    // 4) Global Search: supplier / product → master data tab.
    if (initialAction.tab === 'master') {
      setActiveTab('master');
      return;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAction, grs.length, purchases.length]);

  // Auto-clear highlights after a few seconds.
  useEffect(() => {
    if (!highlightGrId && !highlightPurchaseId && !highlightBarcode) return;
    const t = setTimeout(() => {
      setHighlightGrId(null);
      setHighlightPurchaseId(null);
      setHighlightBarcode(null);
    }, 8000);
    return () => clearTimeout(t);
  }, [highlightGrId, highlightPurchaseId, highlightBarcode]);

  const loadData = async () => {
    try {
      const [suppRes, itemRes, purRes, grRes, payRes, roundOffRes] = await Promise.all([
        axios.get(`${API}/suppliers`),
        axios.get(`${API}/items`),
        axios.get(`${API}/purchases`),
        axios.get(`${API}/grs`),
        axios.get(`${API}/payments`),
        axios.get(`${API}/roundoffs`)
      ]);
      setSuppliers(suppRes.data);
      setItems(itemRes.data);
      setPurchases(purRes.data);
      setGrs(grRes.data);
      setPayments(payRes.data);
      setRoundOffs(roundOffRes.data);
    } catch (err) {
      console.error('Error loading data:', err);
    }
  };

  const calculateAmounts = (data, setData) => {
    const gross = parseFloat(data.gross) || 0;
    const discountPct = parseFloat(data.discount) || 0;
    // CGST, SGST and IGST are in RUPEES (₹)
    const cgstAmt = parseFloat(data.cgst) || 0;
    const sgstAmt = parseFloat(data.sgst) || 0;
    const igstAmt = parseFloat(data.igst) || 0;
    const roundOff = parseFloat(data.round_off) || 0;
    
    const discountAmt = (gross * discountPct) / 100;
    const taxableAmt = gross - discountAmt;
    const gstAmt = cgstAmt + sgstAmt + igstAmt;
    const net = taxableAmt + gstAmt + roundOff;
    
    setData(prev => ({ ...prev, gst_amount: gstAmt, net: net }));
  };

  const savePurchase = async () => {
    try {
      let saved;
      if (currentIndex >= 0) {
        const res = await axios.put(`${API}/purchases/${purchases[currentIndex].id}`, formData);
        saved = res.data;
      } else {
        const res = await axios.post(`${API}/purchases`, formData);
        saved = res.data;
      }
      loadData();
      resetForm();
      // Auto-open the barcode print sheet for the saved bill
      if (saved && (saved.ref_items || []).some(ri => (ri.barcodes || []).length > 0)) {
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
      if (currentGrIndex >= 0 && grs[currentGrIndex]) {
        await axios.put(`${API}/grs/${grs[currentGrIndex].id}`, grFormData);
      } else {
        await axios.post(`${API}/grs`, grFormData);
      }
      loadData();
      resetGrForm();
      alert('GR saved successfully!');
    } catch (err) {
      alert('Error saving GR');
    }
  };

  const savePayment = async () => {
    try {
      await axios.post(`${API}/payments`, paymentForm);
      loadData();
      setPaymentForm({ supplier: '', invoice_no: '', invoice_date: '', amount: 0, payment_date: '', payment_mode: '', reference: '' });
      setEditingPaymentId(null);
      alert('Payment saved successfully!');
    } catch (err) {
      alert('Error saving payment');
    }
  };

  const updatePayment = async () => {
    if (!editingPaymentId) return;
    try {
      await axios.put(`${API}/payments/${editingPaymentId}`, paymentForm);
      await loadData();
      setPaymentForm({ supplier: '', invoice_no: '', invoice_date: '', amount: 0, payment_date: '', payment_mode: '', reference: '' });
      setEditingPaymentId(null);
      alert('Payment updated successfully!');
    } catch (err) {
      alert('Error updating payment');
    }
  };

  const deletePayment = async () => {
    if (!editingPaymentId) return;
    if (!window.confirm('Delete this payment record? The invoice will become unpaid.')) return;
    try {
      await axios.delete(`${API}/payments/${editingPaymentId}`);
      await loadData();
      setPaymentForm({ supplier: '', invoice_no: '', invoice_date: '', amount: 0, payment_date: '', payment_mode: '', reference: '' });
      setEditingPaymentId(null);
      alert('Payment deleted successfully!');
    } catch (err) {
      alert('Error deleting payment');
    }
  };

  const resetForm = () => {
    setFormData({ supplier: '', invoice_no: '', invoice_date: '', gross: 0, discount: 0, cgst: 0, sgst: 0, igst: 0, gst_amount: 0, round_off: 0, net: 0, ref_items: [] });
    setCurrentIndex(-1);
  };

  const resetGrForm = () => {
    setGrFormData({ supplier: '', invoice_no: '', invoice_date: '', ref_invoice: '', gross: 0, discount: 0, cgst: 0, sgst: 0, igst: 0, gst_amount: 0, round_off: 0, net: 0, ref_items: [] });
    setCurrentGrIndex(-1);
  };

  // Delete purchase entry
  const deletePurchase = async () => {
    if (currentIndex < 0 || !purchases[currentIndex]) {
      alert('No purchase selected to delete');
      return;
    }
    if (window.confirm('Are you sure you want to delete this purchase entry?')) {
      try {
        await axios.delete(`${API}/purchases/${purchases[currentIndex].id}`);
        loadData();
        resetForm();
        alert('Purchase deleted successfully!');
      } catch (err) {
        alert('Error deleting purchase');
      }
    }
  };

  // Delete GR entry
  const deleteGR = async () => {
    if (currentGrIndex < 0 || !grs[currentGrIndex]) {
      alert('No GR selected to delete');
      return;
    }
    if (window.confirm('Are you sure you want to delete this GR entry?')) {
      try {
        await axios.delete(`${API}/grs/${grs[currentGrIndex].id}`);
        loadData();
        resetGrForm();
        alert('GR deleted successfully!');
      } catch (err) {
        alert('Error deleting GR');
      }
    }
  };

  // Delete purchase + its associated payments from Reports (works for paid entries too)
  const deletePurchaseFromReports = async (purchase) => {
    const related = payments.filter(p => p.invoice_no === purchase.invoice_no && p.supplier === purchase.supplier);
    const msg = related.length > 0
      ? `This purchase has ${related.length} payment record(s). Delete the purchase along with its payments? This cannot be undone.`
      : 'Delete this purchase entry? This cannot be undone.';
    if (!window.confirm(msg)) return;
    try {
      // Delete payments first
      await Promise.all(related.map(p => axios.delete(`${API}/payments/${p.id}`)));
      // Delete the purchase
      await axios.delete(`${API}/purchases/${purchase.id}`);
      loadData();
      // If the deleted entry is currently loaded in the entry form, reset
      if (currentIndex >= 0 && purchases[currentIndex]?.id === purchase.id) {
        resetForm();
      }
      alert('Purchase deleted successfully!');
    } catch (err) {
      alert('Error deleting purchase');
    }
  };

  const loadPurchase = (index) => {
    setCurrentIndex(index);
    setFormData(purchases[index]);
  };

  // Search invoice by number in Purchase Entry
  const searchPurchaseByInvoice = () => {
    if (!searchInvoice.trim()) return;
    const found = purchases.find(p => p.invoice_no.toLowerCase() === searchInvoice.toLowerCase().trim());
    if (found) {
      const index = purchases.findIndex(p => p.id === found.id);
      setCurrentIndex(index);
      setFormData(found);
      setSearchInvoice('');
    } else {
      alert('Invoice not found');
    }
  };

  // Search GR by number
  const searchGRByInvoice = () => {
    if (!searchGrInvoice.trim()) return;
    const found = grs.find(g => g.invoice_no.toLowerCase() === searchGrInvoice.toLowerCase().trim());
    if (found) {
      const index = grs.findIndex(g => g.id === found.id);
      setCurrentGrIndex(index);
      setGrFormData(found);
      setSearchGrInvoice('');
    } else {
      alert('GR Note not found');
    }
  };

  // Load GR for editing
  const loadGR = (index) => {
    setCurrentGrIndex(index);
    setGrFormData(grs[index]);
  };

  // VIEW button - loads purchase entry for viewing/editing
  const viewPurchaseEntry = (purchase) => {
    const index = purchases.findIndex(p => p.id === purchase.id);
    setCurrentIndex(index);
    setFormData(purchase);
    setActiveTab('entry');
  };

  // VIEW Payment - shows payment details for an invoice
  const viewPaymentDetails = (purchase) => {
    const invoicePayments = payments.filter(p => p.invoice_no === purchase.invoice_no && p.supplier === purchase.supplier);
    if (invoicePayments.length > 0) {
      // Load the first payment for this invoice
      setPaymentForm(invoicePayments[0]);
      setEditingPaymentId(invoicePayments[0].id || null);
    } else {
      setPaymentForm({
        supplier: purchase.supplier,
        invoice_no: purchase.invoice_no,
        invoice_date: purchase.invoice_date,
        amount: 0,
        payment_date: '',
        payment_mode: '',
        reference: ''
      });
      setEditingPaymentId(null);
    }
    setActiveTab('payment');
  };

  // PAY button - pre-fills payment form with the same Bill Amount shown in Reports tab and switches to payment tab
  const payPurchaseEntry = (purchase) => {
    const rawBillAmount = getEffectiveBillAmount(purchase);
    // Round to 2 decimals so the value matches the Bill Amount column display
    const billAmount = Math.round(rawBillAmount * 100) / 100;
    const todayDate = new Date().toISOString().split('T')[0];

    // flushSync ensures state is committed before tab change to avoid empty-form flash
    flushSync(() => {
      setPaymentForm({
        supplier: purchase.supplier || '',
        invoice_no: purchase.invoice_no || '',
        invoice_date: purchase.invoice_date || '',
        amount: billAmount,
        payment_date: todayDate,
        payment_mode: '',
        reference: ''
      });
    });
    setEditingPaymentId(null);
    setActiveTab('payment');
  };

  // Check if purchase is paid
  const isPurchasePaid = (purchase) => {
    const existingPayments = payments.filter(p => p.invoice_no === purchase.invoice_no && p.supplier === purchase.supplier);
    const paidAmount = existingPayments.reduce((sum, p) => sum + p.amount, 0);
    const billAmount = getEffectiveBillAmount(purchase);
    return paidAmount >= billAmount && billAmount > 0;
  };

  // Get GR amount for a purchase
  const getGRAmount = (purchase) => {
    const relatedGRs = grs.filter(g => g.supplier === purchase.supplier && g.ref_invoice === purchase.invoice_no);
    return relatedGRs.reduce((sum, g) => sum + g.net, 0);
  };

  // Get total paid amount for a purchase (sum of payments)
  const getPaidAmount = (purchase) => {
    const invoicePayments = payments.filter(p => p.invoice_no === purchase.invoice_no && p.supplier === purchase.supplier);
    return invoicePayments.reduce((sum, p) => sum + (p.amount || 0), 0);
  };

  // Legacy round off lookup (kept for backward compatibility with older entries)
  const getLegacyRoundOff = (invoiceNo) => {
    const ro = roundOffs.find(r => r.invoice_no === invoiceNo);
    return ro ? ro.value : 0;
  };

  // Returns the round-off saved on an entry, falling back to legacy table when entry.round_off is 0/missing
  const getEntryRoundOff = (entry) => {
    const inline = parseFloat(entry?.round_off) || 0;
    if (inline !== 0) return inline;
    return getLegacyRoundOff(entry?.invoice_no);
  };

  // Final amount on an entry including round off (whether inline or legacy)
  const getEntryFinalAmount = (entry) => {
    const inline = parseFloat(entry?.round_off) || 0;
    if (inline !== 0) return (entry.net || 0); // round_off already baked into net
    return (entry.net || 0) + getLegacyRoundOff(entry?.invoice_no);
  };

  // Lookup supplier GST number by name
  const getSupplierGst = (name) => {
    const s = suppliers.find(sp => sp.name === name);
    return s?.gst || '-';
  };

  // Effective bill amount accounting for whether round_off is inline (already in net) or legacy (needs adding)
  const getEffectiveBillAmount = (purchase) => {
    const grAmt = getGRAmount(purchase);
    const inline = parseFloat(purchase?.round_off) || 0;
    if (inline !== 0) {
      // net already includes round_off
      return (purchase.net || 0) - grAmt;
    }
    return (purchase.net || 0) - grAmt + getLegacyRoundOff(purchase.invoice_no);
  };

  const addSupplier = async () => {
    if (!newSupplier.name) return;
    try {
      await axios.post(`${API}/suppliers`, newSupplier);
      loadData();
      setNewSupplier({ name: '', contact: '', gst: '' });
    } catch (err) {
      alert('Error adding supplier');
    }
  };

  const addItem = async () => {
    if (!newItem) return;
    try {
      await axios.post(`${API}/items`, { name: newItem });
      loadData();
      setNewItem('');
    } catch (err) {
      alert('Error adding item');
    }
  };

  const addRefItem = (type) => {
    if (type === 'purchase') {
      setFormData(prev => ({ ...prev, ref_items: [...prev.ref_items, { item: '', qty: 0 }] }));
    } else {
      setGrFormData(prev => ({ ...prev, ref_items: [...prev.ref_items, { item: '', qty: 0 }] }));
    }
  };

  const updateRefItem = (index, field, value, type) => {
    if (type === 'purchase') {
      const newItems = [...formData.ref_items];
      newItems[index][field] = field === 'qty' ? parseFloat(value) || 0 : value;
      setFormData(prev => ({ ...prev, ref_items: newItems }));
    } else {
      const newItems = [...grFormData.ref_items];
      newItems[index][field] = field === 'qty' ? parseFloat(value) || 0 : value;
      setGrFormData(prev => ({ ...prev, ref_items: newItems }));
    }
  };

  const removeRefItem = (index, type) => {
    if (type === 'purchase') {
      setFormData(prev => {
        const next = { ...prev, ref_items: prev.ref_items.filter((_, i) => i !== index) };
        return recomputeInvoiceTotals(next);
      });
    } else {
      setGrFormData(prev => ({ ...prev, ref_items: prev.ref_items.filter((_, i) => i !== index) }));
    }
  };


  // Merge a new ref_item into an existing list if a matching SKU signature
  // (item + brand + fit + colour + selling_price) already exists. If the new
  // ri carries any barcodes that are already present on an existing line, that
  // line is also treated as the match (same barcode → same physical SKU in
  // stock). On match: per-size qty is summed, qty totals merged, and barcodes
  // unioned. Returns { items, mergedIndex } so the caller can recompute totals
  // and feedback to the user.
  const mergeOrAppendRefItem = (existing, ri) => {
    const norm = (v) => String(v || '').trim().toLowerCase();
    const skuKey = (x) => [norm(x.item), norm(x.brand), norm(x.fit), norm(x.colour || x.color), Number(x.selling_price || 0)].join('|');
    const newKey = skuKey(ri);
    const newCodes = new Set((ri.barcodes || []).map(b => (b.code || '').trim()).filter(Boolean));

    const matchIdx = existing.findIndex((x) => {
      if (skuKey(x) === newKey) return true;
      const xCodes = new Set((x.barcodes || []).map(b => (b.code || '').trim()).filter(Boolean));
      for (const c of newCodes) if (xCodes.has(c)) return true;
      return false;
    });

    if (matchIdx < 0) return { items: [...existing, ri], mergedIndex: -1 };

    const target = { ...existing[matchIdx] };
    const mergedSizes = { ...(target.sizes || {}) };
    Object.entries(ri.sizes || {}).forEach(([sz, q]) => {
      mergedSizes[sz] = (Number(mergedSizes[sz] || 0)) + (Number(q) || 0);
    });
    const mergedQty = Object.values(mergedSizes).reduce((s, q) => s + (Number(q) || 0), 0)
      || ((Number(target.qty) || 0) + (Number(ri.qty) || 0));

    // Union barcodes by code.
    const codeMap = new Map();
    [...(target.barcodes || []), ...(ri.barcodes || [])].forEach((b) => {
      const c = (b.code || '').trim();
      if (c && !codeMap.has(c)) codeMap.set(c, b);
    });

    const merged = {
      ...target,
      sizes: mergedSizes,
      qty: mergedQty,
      barcodes: Array.from(codeMap.values()),
    };

    const items = [...existing];
    items[matchIdx] = merged;
    return { items, mergedIndex: matchIdx };
  };


  // Auto-calculate invoice header totals from the detailed ref_items.
  // gross       = Σ (qty × purchase_price)
  // discountAmt = Σ (qty × purchase_price × purchase_discount%/100)
  // For each item, taxable = lineGross − lineDiscount; cgst/sgst/igst are now %.
  // headerCgst = Σ (taxable × cgst%/100)  — same for SGST / IGST.
  // Header `discount` is stored as % to remain compatible with the existing form.
  const recomputeInvoiceTotals = (data) => {
    const items = data.ref_items || [];
    let gross = 0, discountAmt = 0, cgstAmt = 0, sgstAmt = 0, igstAmt = 0;
    items.forEach(it => {
      const qty = parseFloat(it.qty) || 0;
      const pp = parseFloat(it.purchase_price) || 0;
      const pd = parseFloat(it.purchase_discount) || 0;
      const lineGross = qty * pp;
      const lineDisc = lineGross * (pd / 100);
      const taxable = lineGross - lineDisc;
      gross += lineGross;
      discountAmt += lineDisc;
      cgstAmt += taxable * ((parseFloat(it.cgst) || 0) / 100);
      sgstAmt += taxable * ((parseFloat(it.sgst) || 0) / 100);
      igstAmt += taxable * ((parseFloat(it.igst) || 0) / 100);
    });
    const discountPct = gross > 0 ? +((discountAmt / gross) * 100).toFixed(2) : 0;
    const gstAmt = cgstAmt + sgstAmt + igstAmt;
    const roundOff = parseFloat(data.round_off) || 0;
    const net = (gross - discountAmt) + gstAmt + roundOff;
    return {
      ...data,
      gross: +gross.toFixed(2),
      discount: discountPct,
      cgst: +cgstAmt.toFixed(2),
      sgst: +sgstAmt.toFixed(2),
      igst: +igstAmt.toFixed(2),
      gst_amount: +gstAmt.toFixed(2),
      net: +net.toFixed(2),
    };
  };

  const getFilteredPurchases = () => {
    const q = (searchInvoice || '').trim().toLowerCase();
    return purchases.filter(p => {
      if (supplierFilter && p.supplier !== supplierFilter) return false;
      if (dateFilter.from && p.invoice_date < dateFilter.from) return false;
      if (dateFilter.to && p.invoice_date > dateFilter.to) return false;
      // Reports-tab uses this too; when user (or Global Search) has an
      // invoice-no query, filter the reports table by it as well.
      if (activeTab === 'reports' && q) {
        if (!(p.invoice_no || '').toLowerCase().includes(q)) return false;
      }
      return true;
    });
  };

  const exportGSTToExcel = async () => {
    const gstData = purchases.map(p => {
      const taxable = p.gross - (p.gross * p.discount / 100);
      const roundOff = getEntryRoundOff(p);
      const finalAmount = getEntryFinalAmount(p);
      return {
        'Supplier': p.supplier,
        'GST No': getSupplierGst(p.supplier),
        'Invoice No': p.invoice_no,
        'Invoice Date': p.invoice_date,
        'Gross': p.gross,
        'Discount %': p.discount,
        'Taxable': taxable,
        'CGST (₹)': p.cgst || 0,
        'SGST (₹)': p.sgst || 0,
        'IGST (₹)': p.igst || 0,
        'Total GST': p.gst_amount,
        'Net': p.net,
        'Round Off': roundOff,
        'Net + Round Off': finalAmount
      };
    });
    await exportStyledExcel(gstData, {
      title: 'GST RETURN REPORT',
      subtitle: `Generated on ${new Date().toLocaleDateString('en-IN')} | Total Records: ${gstData.length}`,
      currencyColumns: ['Gross', 'Taxable', 'CGST (₹)', 'SGST (₹)', 'IGST (₹)', 'Total GST', 'Net', 'Round Off', 'Net + Round Off'],
      sheetName: 'GST Return',
      filename: 'gst_return.xlsx',
      showSummary: true,
      summaryColumns: ['Gross', 'Taxable', 'CGST (₹)', 'SGST (₹)', 'IGST (₹)', 'Total GST', 'Net', 'Round Off', 'Net + Round Off']
    });
  };

  const getTotalsBySupplier = () => {
    const totals = {};
    purchases.forEach(p => {
      if (!totals[p.supplier]) totals[p.supplier] = { purchase: 0, gr: 0, paid: 0 };
      totals[p.supplier].purchase += p.net;
    });
    grs.forEach(g => {
      if (!totals[g.supplier]) totals[g.supplier] = { purchase: 0, gr: 0, paid: 0 };
      totals[g.supplier].gr += g.net;
    });
    payments.forEach(pay => {
      if (!totals[pay.supplier]) totals[pay.supplier] = { purchase: 0, gr: 0, paid: 0 };
      totals[pay.supplier].paid += pay.amount;
    });
    return totals;
  };

  // Filter helpers for Performance tab date range
  const inPerfRange = (dateStr) => {
    if (!perfDateFilter.from && !perfDateFilter.to) return true;
    if (!dateStr) return false;
    if (perfDateFilter.from && dateStr < perfDateFilter.from) return false;
    if (perfDateFilter.to && dateStr > perfDateFilter.to) return false;
    return true;
  };
  const getPerfPurchases = () => purchases.filter(p => inPerfRange(p.invoice_date));
  const getPerfGRs = () => grs.filter(g => inPerfRange(g.invoice_date));

  const getItemPerformance = () => {
    const itemStats = {};
    getPerfPurchases().forEach(p => {
      p.ref_items?.forEach(ri => {
        if (!itemStats[ri.item]) itemStats[ri.item] = { purchase: 0, gr: 0 };
        itemStats[ri.item].purchase += ri.qty;
      });
    });
    getPerfGRs().forEach(g => {
      g.ref_items?.forEach(ri => {
        if (!itemStats[ri.item]) itemStats[ri.item] = { purchase: 0, gr: 0 };
        itemStats[ri.item].gr += ri.qty;
      });
    });
    return itemStats;
  };

  return (
    <AppWrapper appId="purchase" onBack={onBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme}>
      {/* Tabs */}
      <div className={`flex flex-wrap gap-2 mb-6 p-2 rounded-xl ${tabBgClass}`}>
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-all ${activeTab === tab.id ? 'bg-blue-500 text-white' : tabInactiveClass}`}
          >
            <tab.icon className="w-4 h-4" />
            {tab.name}
          </button>
        ))}
      </div>

      {/* Purchase Entry Tab */}
      {activeTab === 'entry' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <h2 className={`text-xl font-semibold mb-4 ${textClass}`}>Purchase Entry</h2>
          
          {/* Search Box */}
          <div className={`flex gap-2 mb-4 p-3 rounded-lg ${isDarkMode ? 'bg-slate-700/30' : 'bg-gray-100'}`}>
            <div className="flex-1">
              <label className={`block text-sm mb-1 ${labelClass}`}>Search by Invoice No</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={searchInvoice}
                  onChange={(e) => setSearchInvoice(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && searchPurchaseByInvoice()}
                  placeholder="Enter Invoice No to search..."
                  className={`flex-1 px-3 py-2 border rounded-lg ${inputClass}`}
                />
                <button 
                  onClick={searchPurchaseByInvoice}
                  className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 flex items-center gap-2"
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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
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
              <label className={`block text-sm mb-1 ${labelClass}`}>Invoice No</label>
              <input
                type="text"
                value={formData.invoice_no}
                onChange={(e) => setFormData(prev => ({ ...prev, invoice_no: e.target.value }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Invoice Date</label>
              <input
                type="date"
                value={formData.invoice_date}
                onChange={(e) => setFormData(prev => ({ ...prev, invoice_date: e.target.value }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-7 gap-4 mb-4">
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Gross (₹)</label>
              <input
                type="number"
                value={formData.gross}
                onChange={(e) => { setFormData(prev => ({ ...prev, gross: parseFloat(e.target.value) || 0 })); }}
                onBlur={() => calculateAmounts(formData, setFormData)}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Discount %</label>
              <input
                type="number"
                value={formData.discount}
                onChange={(e) => { setFormData(prev => ({ ...prev, discount: parseFloat(e.target.value) || 0 })); }}
                onBlur={() => calculateAmounts(formData, setFormData)}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>CGST (₹)</label>
              <input
                type="number"
                value={formData.cgst}
                onChange={(e) => { setFormData(prev => ({ ...prev, cgst: parseFloat(e.target.value) || 0 })); }}
                onBlur={() => calculateAmounts(formData, setFormData)}
                step="0.01"
                placeholder="Enter amount in ₹"
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>SGST (₹)</label>
              <input
                type="number"
                value={formData.sgst}
                onChange={(e) => { setFormData(prev => ({ ...prev, sgst: parseFloat(e.target.value) || 0 })); }}
                onBlur={() => calculateAmounts(formData, setFormData)}
                step="0.01"
                placeholder="Enter amount in ₹"
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>IGST (₹)</label>
              <input
                type="number"
                value={formData.igst}
                onChange={(e) => { setFormData(prev => ({ ...prev, igst: parseFloat(e.target.value) || 0 })); }}
                onBlur={() => calculateAmounts(formData, setFormData)}
                step="0.01"
                placeholder="Enter amount in ₹"
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
                data-testid="purchase-igst-input"
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>GST Amount (₹)</label>
              <input
                type="number"
                value={formData.gst_amount.toFixed(2)}
                readOnly
                className={`w-full px-3 py-2 border rounded-lg ${isDarkMode ? 'bg-slate-600 border-slate-600 text-slate-300' : 'bg-gray-100 border-gray-300 text-gray-600'}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Round Off (₹)</label>
              <input
                type="number"
                value={formData.round_off}
                onChange={(e) => { setFormData(prev => ({ ...prev, round_off: parseFloat(e.target.value) || 0 })); }}
                onBlur={() => calculateAmounts(formData, setFormData)}
                step="0.01"
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Net (₹)</label>
              <input
                type="number"
                value={formData.net.toFixed(2)}
                readOnly
                className={`w-full px-3 py-2 border rounded-lg font-bold ${isDarkMode ? 'bg-slate-600 border-slate-600 text-green-400' : 'bg-green-50 border-green-300 text-green-600'}`}
              />
            </div>
          </div>

          {/* Reference Items - new detailed wizard */}
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <label className={`text-sm ${labelClass}`}>
                Items in this Invoice
                <span className={`ml-2 inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${isDarkMode ? 'bg-blue-500/20 text-blue-300' : 'bg-blue-100 text-blue-700'}`} data-testid="purchase-total-pieces">
                  {formData.ref_items.reduce((s, r) => s + (parseInt(r.qty) || 0), 0)} piece(s)
                </span>
              </label>
              <button
                onClick={() => { setWizardInitial(null); setWizardEditIndex(-1); setWizardOpen(true); }}
                className="px-3 py-1.5 bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-600 hover:to-purple-700 text-white text-sm rounded-lg flex items-center gap-1 shadow-md"
                data-testid="purchase-add-item-btn"
              >
                <Plus className="w-4 h-4" /> Add Item
              </button>
            </div>
            {formData.ref_items.length === 0 && (
              <div className={`text-center py-4 rounded-lg border border-dashed text-sm ${isDarkMode ? 'border-slate-600 text-slate-400' : 'border-gray-300 text-gray-500'}`}>
                No items yet. Click "Add Item" to open the wizard.
              </div>
            )}
            {formData.ref_items.map((ri, idx) => {
              const sizesStr = ri.sizes && Object.keys(ri.sizes).length
                ? Object.entries(ri.sizes).filter(([, q]) => q > 0).map(([s, q]) => `${s}:${q}`).join(', ')
                : '';
              const isDetailed = !!(ri.fit || ri.brand || ri.colour || ri.purchase_price || sizesStr);
              return (
                <div key={idx} className={`mb-2 p-3 rounded-lg border flex items-start justify-between gap-3 ${isDarkMode ? 'bg-slate-700/40 border-slate-600' : 'bg-gray-50 border-gray-200'}`}>
                  <div className="flex-1 min-w-0">
                    <div className={`font-semibold ${textClass}`}>
                      {ri.item || '(no item)'} <span className={`text-xs font-normal ${labelClass}`}>× {ri.qty || 0}</span>
                    </div>
                    {isDetailed && (
                      <div className={`text-xs mt-1 ${labelClass}`}>
                        {[ri.brand, ri.fit, ri.colour].filter(Boolean).join(' • ')}
                        {sizesStr && <> • Sizes: <span className={textClass}>{sizesStr}</span></>}
                        {ri.selling_price > 0 && <> • Sell: ₹{ri.selling_price}{ri.selling_discount > 0 && <> (− ₹{ri.selling_discount})</>}</>}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {isDetailed && (
                      <button
                        onClick={() => { setWizardInitial(ri); setWizardEditIndex(idx); setWizardOpen(true); }}
                        className={`p-2 rounded ${isDarkMode ? 'hover:bg-slate-600 text-slate-300' : 'hover:bg-gray-200 text-gray-600'}`}
                        title="Edit"
                      >
                        <Settings className="w-4 h-4" />
                      </button>
                    )}
                    <button onClick={() => removeRefItem(idx, 'purchase')} className="p-2 text-red-400 hover:bg-red-500/20 rounded" title="Remove">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex gap-2">
            <button onClick={savePurchase} className="px-6 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 flex items-center gap-2">
              <Save className="w-4 h-4" /> Save
            </button>
            <button onClick={resetForm} className={`px-6 py-2 rounded-lg ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}>Reset</button>
            {currentIndex >= 0 && (
              <button onClick={deletePurchase} className="px-6 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 flex items-center gap-2">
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
              <label className={`block text-sm mb-1 ${labelClass}`}>Search by GR Note No</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={searchGrInvoice}
                  onChange={(e) => setSearchGrInvoice(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && searchGRByInvoice()}
                  placeholder="Enter GR Note No to search..."
                  className={`flex-1 px-3 py-2 border rounded-lg ${inputClass}`}
                />
                <button 
                  onClick={searchGRByInvoice}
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
              <span className="ml-3 px-3 py-1 rounded-full text-xs bg-emerald-500/20 text-emerald-400 border border-emerald-500/40" data-testid="pa-deeplink-highlight">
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
              <label className={`block text-sm mb-1 ${labelClass}`}>GR Note No</label>
              <input
                type="text"
                value={grFormData.invoice_no}
                onChange={(e) => setGrFormData(prev => ({ ...prev, invoice_no: e.target.value }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>GR Date</label>
              <input
                type="date"
                value={grFormData.invoice_date}
                onChange={(e) => setGrFormData(prev => ({ ...prev, invoice_date: e.target.value }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Ref Invoice</label>
              <select
                value={grFormData.ref_invoice}
                onChange={(e) => setGrFormData(prev => ({ ...prev, ref_invoice: e.target.value }))}
                disabled={!grFormData.supplier}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass} ${!grFormData.supplier ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                <option value="">{grFormData.supplier ? 'Select Invoice' : 'Select supplier first'}</option>
                {purchases
                  .filter(p => p.supplier === grFormData.supplier)
                  .map(p => (
                    <option key={p.id} value={p.invoice_no}>
                      {p.invoice_no} ({p.invoice_date}) — ₹{(p.net || 0).toFixed(2)}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-7 gap-4 mb-4">
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Gross (₹)</label>
              <input
                type="number"
                value={grFormData.gross}
                onChange={(e) => setGrFormData(prev => ({ ...prev, gross: parseFloat(e.target.value) || 0 }))}
                onBlur={() => calculateAmounts(grFormData, setGrFormData)}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Discount %</label>
              <input
                type="number"
                value={grFormData.discount}
                onChange={(e) => setGrFormData(prev => ({ ...prev, discount: parseFloat(e.target.value) || 0 }))}
                onBlur={() => calculateAmounts(grFormData, setGrFormData)}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>CGST (₹)</label>
              <input
                type="number"
                value={grFormData.cgst}
                onChange={(e) => setGrFormData(prev => ({ ...prev, cgst: parseFloat(e.target.value) || 0 }))}
                onBlur={() => calculateAmounts(grFormData, setGrFormData)}
                step="0.01"
                placeholder="Enter amount in ₹"
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>SGST (₹)</label>
              <input
                type="number"
                value={grFormData.sgst}
                onChange={(e) => setGrFormData(prev => ({ ...prev, sgst: parseFloat(e.target.value) || 0 }))}
                onBlur={() => calculateAmounts(grFormData, setGrFormData)}
                step="0.01"
                placeholder="Enter amount in ₹"
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>IGST (₹)</label>
              <input
                type="number"
                value={grFormData.igst}
                onChange={(e) => setGrFormData(prev => ({ ...prev, igst: parseFloat(e.target.value) || 0 }))}
                onBlur={() => calculateAmounts(grFormData, setGrFormData)}
                step="0.01"
                placeholder="Enter amount in ₹"
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
                data-testid="gr-igst-input"
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>GST Amount (₹)</label>
              <input type="number" value={grFormData.gst_amount.toFixed(2)} readOnly className={`w-full px-3 py-2 border rounded-lg ${isDarkMode ? 'bg-slate-600 border-slate-600 text-slate-300' : 'bg-gray-100 border-gray-300 text-gray-600'}`} />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Round Off (₹)</label>
              <input
                type="number"
                value={grFormData.round_off}
                onChange={(e) => setGrFormData(prev => ({ ...prev, round_off: parseFloat(e.target.value) || 0 }))}
                onBlur={() => calculateAmounts(grFormData, setGrFormData)}
                step="0.01"
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Net (₹)</label>
              <input type="number" value={grFormData.net.toFixed(2)} readOnly className={`w-full px-3 py-2 border rounded-lg font-bold ${isDarkMode ? 'bg-slate-600 border-slate-600 text-red-400' : 'bg-red-50 border-red-300 text-red-600'}`} />
            </div>
          </div>

          {/* Reference Items - manual selection (no barcode scan) */}
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <label className={`text-sm ${labelClass}`}>Reference Items</label>
              <button onClick={() => addRefItem('gr')} className="text-blue-400 hover:text-blue-300 text-sm flex items-center gap-1">
                <Plus className="w-4 h-4" /> Add Item
              </button>
            </div>
            {grFormData.ref_items.map((ri, idx) => (
              <div key={idx} className="flex gap-2 mb-2">
                <select value={ri.item} onChange={(e) => updateRefItem(idx, 'item', e.target.value, 'gr')} className={`flex-1 px-3 py-2 border rounded-lg ${inputClass}`}>
                  <option value="">Select Item</option>
                  {items.map(i => <option key={i.id} value={i.name}>{i.name}</option>)}
                </select>
                <input type="number" value={ri.qty} onChange={(e) => updateRefItem(idx, 'qty', e.target.value, 'gr')} placeholder="Qty" className={`w-24 px-3 py-2 border rounded-lg ${inputClass}`} />
                <button onClick={() => removeRefItem(idx, 'gr')} className="p-2 text-red-400 hover:bg-red-500/20 rounded-lg" data-testid={`gr-remove-item-${idx}`}><X className="w-4 h-4" /></button>
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <button onClick={saveGR} className="px-6 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600 flex items-center gap-2">
              <Save className="w-4 h-4" /> {currentGrIndex >= 0 ? 'Update GR' : 'Save GR'}
            </button>
            <button onClick={resetGrForm} className={`px-6 py-2 rounded-lg ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}>Reset</button>
            {currentGrIndex >= 0 && (
              <button onClick={deleteGR} className="px-6 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 flex items-center gap-2">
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
              <label className={`block text-sm mb-1 ${labelClass}`}>Invoice No</label>
              <input
                type="text"
                value={paymentForm.invoice_no}
                onChange={(e) => setPaymentForm(prev => ({ ...prev, invoice_no: e.target.value }))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Invoice Date</label>
              <input
                type="date"
                value={paymentForm.invoice_date}
                onChange={(e) => setPaymentForm(prev => ({ ...prev, invoice_date: e.target.value }))}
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
                <button onClick={updatePayment} data-testid="purchase-payment-update-btn" className="px-6 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 flex items-center gap-2">
                  <Save className="w-4 h-4" /> Update Payment
                </button>
                <button onClick={deletePayment} data-testid="purchase-payment-delete-btn" className="px-6 py-2 bg-rose-500 text-white rounded-lg hover:bg-rose-600 flex items-center gap-2">
                  <Trash2 className="w-4 h-4" /> Delete Payment
                </button>
                <button
                  onClick={() => {
                    setPaymentForm({ supplier: '', invoice_no: '', invoice_date: '', amount: 0, payment_date: '', payment_mode: '', reference: '' });
                    setEditingPaymentId(null);
                  }}
                  data-testid="purchase-payment-cancel-btn"
                  className={`px-6 py-2 rounded-lg ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}
                >Cancel</button>
              </>
            ) : (
              <button onClick={savePayment} data-testid="purchase-payment-save-btn" className="px-6 py-2 bg-purple-500 text-white rounded-lg hover:bg-purple-600 flex items-center gap-2">
                <Save className="w-4 h-4" /> Save Payment
              </button>
            )}
          </div>
        </div>
      )}

      {/* Reports Tab */}
      {activeTab === 'ledger' && <SupplierLedger kind="gst" isDarkMode={isDarkMode} />}

      {activeTab === 'reports' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <h2 className={`text-xl font-semibold mb-4 ${textClass}`}>Purchase Reports</h2>
          
          {/* Filters */}
          <div className="flex flex-wrap gap-4 mb-6">
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>From Date</label>
              <input type="date" value={dateFilter.from} onChange={(e) => setDateFilter(prev => ({ ...prev, from: e.target.value }))} className={`px-3 py-2 border rounded-lg ${inputClass}`} />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>To Date</label>
              <input type="date" value={dateFilter.to} onChange={(e) => setDateFilter(prev => ({ ...prev, to: e.target.value }))} className={`px-3 py-2 border rounded-lg ${inputClass}`} />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Supplier</label>
              <select value={supplierFilter} onChange={(e) => setSupplierFilter(e.target.value)} className={`px-3 py-2 border rounded-lg ${inputClass}`}>
                <option value="">All Suppliers</option>
                {suppliers.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Invoice #</label>
              <input
                type="text"
                value={searchInvoice}
                onChange={(e) => setSearchInvoice(e.target.value)}
                placeholder="Invoice no…"
                data-testid="purchase-reports-invoice-search"
                className={`px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            {(() => {
              const filtered = getFilteredPurchases();
              const totalBills = filtered.length;
              const totalValue = filtered.reduce((sum, p) => {
                const paid = getPaidAmount(p);
                return sum + (paid > 0 ? paid : getEffectiveBillAmount(p));
              }, 0);
              return (
                <>
                  <div className={`ml-auto flex flex-col justify-end px-4 py-2 rounded-lg border ${isDarkMode ? 'bg-blue-500/10 border-blue-500/30' : 'bg-blue-50 border-blue-200'}`} data-testid="purchase-total-bills-tile">
                    <span className={`text-xs ${labelClass}`}>Total Bills</span>
                    <span className={`text-lg font-bold ${isDarkMode ? 'text-blue-400' : 'text-blue-700'}`}>{totalBills}</span>
                  </div>
                  <div className={`flex flex-col justify-end px-4 py-2 rounded-lg border ${isDarkMode ? 'bg-green-500/10 border-green-500/30' : 'bg-green-50 border-green-200'}`} data-testid="purchase-total-value-tile">
                    <span className={`text-xs ${labelClass}`}>Total Purchase Value</span>
                    <span className={`text-lg font-bold ${isDarkMode ? 'text-green-400' : 'text-green-700'}`}>₹{totalValue.toFixed(2)}</span>
                  </div>
                </>
              );
            })()}
          </div>

          {/* Purchase List */}
          <h3 className={`text-lg font-medium mb-3 ${textClass}`}>Purchase List</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className={`border-b ${tableHeaderClass}`}>
                  <th className="text-left py-2 px-2">Invoice Date</th>
                  <th className="text-left py-2 px-2">Supplier Name</th>
                  <th className="text-left py-2 px-2">Invoice No.</th>
                  <th className="text-right py-2 px-2">Gross Amt. (₹)</th>
                  <th className="text-right py-2 px-2">Discount (₹)</th>
                  <th className="text-right py-2 px-2">GST (₹)</th>
                  <th className="text-right py-2 px-2">Net Amt. (₹)</th>
                  <th className="text-right py-2 px-2">GR Amt. (₹)</th>
                  <th className="text-right py-2 px-2">Bill Amount (₹)</th>
                  <th className="text-center py-2 px-2">Status</th>
                  <th className="text-center py-2 px-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {getFilteredPurchases().map(p => {
                  const discountAmt = (p.gross * p.discount) / 100;
                  const grAmt = getGRAmount(p);
                  const paidAmt = getPaidAmount(p);
                  const calculatedBillAmount = getEffectiveBillAmount(p);
                  // When paid, use the actual payment amount as the bill amount
                  const billAmount = paidAmt > 0 ? paidAmt : calculatedBillAmount;
                  const paid = isPurchasePaid(p);
                  const isHighlighted = highlightPurchaseId === p.id;

                  return (
                    <tr key={p.id} data-testid={`purchase-row-${p.invoice_no}`} className={`border-b ${tableRowClass} ${paid ? (isDarkMode ? 'bg-green-500/10' : 'bg-green-50') : ''} ${isHighlighted ? 'ring-2 ring-amber-400 animate-pulse' : ''}`}>
                      <td className={`py-2 px-2 ${paid ? 'text-green-500' : textClass}`}>{p.invoice_date}</td>
                      <td className={`py-2 px-2 ${paid ? 'text-green-500' : textClass}`}>{p.supplier}</td>
                      <td className={`py-2 px-2 ${paid ? 'text-green-500' : textClass}`}>{p.invoice_no}</td>
                      <td className={`text-right py-2 px-2 ${paid ? 'text-green-500' : textClass}`}>₹{p.gross.toFixed(2)}</td>
                      <td className={`text-right py-2 px-2 ${paid ? 'text-green-500' : textClass}`}>₹{discountAmt.toFixed(2)}</td>
                      <td className={`text-right py-2 px-2 ${paid ? 'text-green-500' : textClass}`}>₹{p.gst_amount.toFixed(2)}</td>
                      <td className={`text-right py-2 px-2 ${paid ? 'text-green-500' : textClass}`}>₹{p.net.toFixed(2)}</td>
                      <td className={`text-right py-2 px-2 ${grAmt > 0 ? 'text-red-400' : paid ? 'text-green-500' : textClass}`}>₹{grAmt.toFixed(2)}</td>
                      <td className={`text-right py-2 px-2 font-bold ${paid ? 'text-green-500' : textClass}`}>₹{billAmount.toFixed(2)}</td>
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
                                data-testid="purchase-view-barcode-paid"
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
                                data-testid="purchase-view-barcode"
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

      {/* GST Return Tab */}
      {activeTab === 'gst' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
            <h2 className={`text-xl font-semibold ${textClass}`}>GST Return</h2>
            <button onClick={exportGSTToExcel} className="px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600 flex items-center gap-2">
              <Download className="w-4 h-4" /> Export to Excel
            </button>
          </div>

          {/* Toggle: Purchase vs Goods Return */}
          <div className={`inline-flex rounded-lg p-1 mb-4 ${isDarkMode ? 'bg-slate-700/50' : 'bg-gray-100'}`}>
            <button
              onClick={() => setGstView('purchase')}
              className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${gstView === 'purchase' ? 'bg-blue-500 text-white' : tabInactiveClass}`}
              data-testid="gst-toggle-purchase"
            >
              Purchase Return
            </button>
            <button
              onClick={() => setGstView('gr')}
              className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${gstView === 'gr' ? 'bg-green-500 text-white' : tabInactiveClass}`}
              data-testid="gst-toggle-gr"
            >
              Goods Return
            </button>
          </div>

          {/* From/To Date Filter */}
          <div className="flex flex-wrap gap-4 mb-6">
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>From Date</label>
              <input
                type="date"
                value={gstDateFilter.from}
                onChange={(e) => setGstDateFilter(prev => ({ ...prev, from: e.target.value }))}
                className={`px-3 py-2 border rounded-lg ${inputClass}`}
                data-testid="gst-date-from"
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>To Date</label>
              <input
                type="date"
                value={gstDateFilter.to}
                onChange={(e) => setGstDateFilter(prev => ({ ...prev, to: e.target.value }))}
                className={`px-3 py-2 border rounded-lg ${inputClass}`}
                data-testid="gst-date-to"
              />
            </div>
            {(gstDateFilter.from || gstDateFilter.to) && (
              <div className="flex items-end">
                <button
                  onClick={() => setGstDateFilter({ from: '', to: '' })}
                  className={`px-3 py-2 rounded-lg text-sm ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {(() => {
            // Filter records based on selected toggle and date range
            const sourceRecords = gstView === 'purchase' ? purchases : grs;
            const filtered = sourceRecords.filter(r => {
              if (gstDateFilter.from && r.invoice_date < gstDateFilter.from) return false;
              if (gstDateFilter.to && r.invoice_date > gstDateFilter.to) return false;
              return true;
            });
            const isPurchase = gstView === 'purchase';
            const totalNet = filtered.reduce((sum, r) => sum + (r.net || 0), 0);
            const totalGst = filtered.reduce((sum, r) => sum + (r.gst_amount || 0), 0);
            const totalCgst = filtered.reduce((sum, r) => sum + (r.cgst || 0), 0);
            const totalSgst = filtered.reduce((sum, r) => sum + (r.sgst || 0), 0);
            const totalIgst = filtered.reduce((sum, r) => sum + (r.igst || 0), 0);
            const totalRoundOff = filtered.reduce((sum, r) => sum + getEntryRoundOff(r), 0);

            return (
              <>
                {/* GST Summary */}
                <div className="grid grid-cols-1 md:grid-cols-6 gap-4 mb-6">
                  <div className={`rounded-lg p-4 ${isDarkMode ? 'bg-slate-700/50' : 'bg-gray-100'}`}>
                    <p className={`text-sm ${labelClass}`}>{isPurchase ? 'Total Purchases' : 'Total Goods Return'}</p>
                    <p className={`text-2xl font-bold ${textClass}`}>₹{totalNet.toFixed(2)}</p>
                  </div>
                  <div className={`rounded-lg p-4 ${isDarkMode ? 'bg-slate-700/50' : 'bg-blue-50'}`}>
                    <p className={`text-sm ${labelClass}`}>Total CGST</p>
                    <p className={`text-2xl font-bold ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`}>₹{totalCgst.toFixed(2)}</p>
                  </div>
                  <div className={`rounded-lg p-4 ${isDarkMode ? 'bg-slate-700/50' : 'bg-purple-50'}`}>
                    <p className={`text-sm ${labelClass}`}>Total SGST</p>
                    <p className={`text-2xl font-bold ${isDarkMode ? 'text-purple-400' : 'text-purple-600'}`}>₹{totalSgst.toFixed(2)}</p>
                  </div>
                  <div className={`rounded-lg p-4 ${isDarkMode ? 'bg-slate-700/50' : 'bg-pink-50'}`}>
                    <p className={`text-sm ${labelClass}`}>Total IGST</p>
                    <p className={`text-2xl font-bold ${isDarkMode ? 'text-pink-400' : 'text-pink-600'}`}>₹{totalIgst.toFixed(2)}</p>
                  </div>
                  <div className={`rounded-lg p-4 ${isDarkMode ? 'bg-slate-700/50' : 'bg-green-50'}`}>
                    <p className={`text-sm ${labelClass}`}>Total GST</p>
                    <p className="text-2xl font-bold text-green-500">₹{totalGst.toFixed(2)}</p>
                  </div>
                  <div className={`rounded-lg p-4 ${isDarkMode ? 'bg-slate-700/50' : 'bg-yellow-50'}`}>
                    <p className={`text-sm ${labelClass}`}>Total Round Off</p>
                    <p className={`text-2xl font-bold ${isDarkMode ? 'text-yellow-400' : 'text-yellow-600'}`}>₹{totalRoundOff.toFixed(2)}</p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className={`border-b ${tableHeaderClass}`}>
                        <th className="text-left py-2 px-2">Supplier</th>
                        <th className="text-left py-2 px-2">GST No.</th>
                        <th className="text-left py-2 px-2">{isPurchase ? 'Invoice' : 'GR Note'}</th>
                        <th className="text-left py-2 px-2">Date</th>
                        {!isPurchase && <th className="text-left py-2 px-2">Ref Invoice</th>}
                        <th className="text-right py-2 px-2">Taxable</th>
                        <th className="text-right py-2 px-2">CGST</th>
                        <th className="text-right py-2 px-2">SGST</th>
                        <th className="text-right py-2 px-2">IGST</th>
                        <th className="text-right py-2 px-2">Total Tax</th>
                        <th className="text-right py-2 px-2">Round Off</th>
                        <th className="text-right py-2 px-2">Net + Round Off</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map(r => {
                        const taxable = (r.gross || 0) - ((r.gross || 0) * (r.discount || 0) / 100);
                        const roundOff = getEntryRoundOff(r);
                        const finalAmount = getEntryFinalAmount(r);
                        return (
                          <tr key={r.id} className={`border-b ${tableRowClass}`}>
                            <td className={`py-2 px-2 ${textClass}`}>{r.supplier}</td>
                            <td className={`py-2 px-2 font-mono text-xs ${textClass}`}>{getSupplierGst(r.supplier)}</td>
                            <td className={`py-2 px-2 ${textClass}`}>{r.invoice_no}</td>
                            <td className={`py-2 px-2 ${textClass}`}>{r.invoice_date}</td>
                            {!isPurchase && <td className={`py-2 px-2 ${textClass}`}>{r.ref_invoice || '-'}</td>}
                            <td className={`text-right py-2 px-2 ${textClass}`}>₹{taxable.toFixed(2)}</td>
                            <td className={`text-right py-2 px-2 ${textClass}`}>₹{(r.cgst || 0).toFixed(2)}</td>
                            <td className={`text-right py-2 px-2 ${textClass}`}>₹{(r.sgst || 0).toFixed(2)}</td>
                            <td className={`text-right py-2 px-2 ${textClass}`}>₹{(r.igst || 0).toFixed(2)}</td>
                            <td className={`text-right py-2 px-2 font-bold ${textClass}`}>₹{(r.gst_amount || 0).toFixed(2)}</td>
                            <td className={`text-right py-2 px-2 ${isDarkMode ? 'text-yellow-400' : 'text-yellow-600'}`}>₹{roundOff.toFixed(2)}</td>
                            <td className={`text-right py-2 px-2 font-bold ${isPurchase ? 'text-green-500' : 'text-red-500'}`}>
                              ₹{finalAmount.toFixed(2)}
                            </td>
                          </tr>
                        );
                      })}
                      {filtered.length === 0 && (
                        <tr>
                          <td colSpan={isPurchase ? 11 : 12} className={`py-6 text-center ${labelClass}`}>
                            No records found for the selected filter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            );
          })()}
        </div>
      )}

      {/* Performance Tab */}
      {activeTab === 'performance' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <h2 className={`text-xl font-semibold mb-4 ${textClass}`}>Performance Analysis</h2>

          {/* From/To Date Filter */}
          <div className="flex flex-wrap gap-4 mb-6 items-end">
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>From Date</label>
              <input
                type="date"
                value={perfDateFilter.from}
                onChange={(e) => setPerfDateFilter(prev => ({ ...prev, from: e.target.value }))}
                className={`px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>To Date</label>
              <input
                type="date"
                value={perfDateFilter.to}
                onChange={(e) => setPerfDateFilter(prev => ({ ...prev, to: e.target.value }))}
                className={`px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            {(perfDateFilter.from || perfDateFilter.to) && (
              <button
                onClick={() => setPerfDateFilter({ from: '', to: '' })}
                className={`px-3 py-2 rounded-lg text-sm ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}
              >
                Clear
              </button>
            )}
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            <div className={`rounded-lg p-4 ${isDarkMode ? 'bg-slate-700/50' : 'bg-gray-100'}`}>
              <p className={`text-sm mb-2 ${labelClass}`}>Total Purchase Net</p>
              <p className="text-3xl font-bold text-green-500">₹{getPerfPurchases().reduce((sum, p) => sum + p.net, 0).toFixed(2)}</p>
            </div>
            <div className={`rounded-lg p-4 ${isDarkMode ? 'bg-slate-700/50' : 'bg-gray-100'}`}>
              <p className={`text-sm mb-2 ${labelClass}`}>Total GR Net</p>
              <p className="text-3xl font-bold text-red-400">₹{getPerfGRs().reduce((sum, g) => sum + g.net, 0).toFixed(2)}</p>
            </div>
          </div>

          <h3 className={`text-lg font-medium mb-3 ${textClass}`}>Item-wise Performance</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className={`border-b ${tableHeaderClass}`}>
                  <th className="text-left py-2 px-3">Item</th>
                  <th className="text-right py-2 px-3">Purchase Qty</th>
                  <th className="text-right py-2 px-3">GR Qty</th>
                  <th className="text-right py-2 px-3">Net Qty</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(getItemPerformance()).map(([item, data]) => (
                  <tr key={item} className={`border-b ${tableRowClass}`}>
                    <td className={`py-2 px-3 ${textClass}`}>{item}</td>
                    <td className="text-right py-2 px-3 text-green-500">{data.purchase}</td>
                    <td className="text-right py-2 px-3 text-red-400">{data.gr}</td>
                    <td className={`text-right py-2 px-3 font-bold ${textClass}`}>{data.purchase - data.gr}</td>
                  </tr>
                ))}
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
            
            <div className="grid grid-cols-3 gap-2 mb-4">
              <input
                type="text"
                value={newSupplier.name}
                onChange={(e) => setNewSupplier(prev => ({ ...prev, name: e.target.value }))}
                placeholder="Name"
                className={`px-3 py-2 border rounded-lg text-sm ${inputClass}`}
              />
              <input
                type="text"
                value={newSupplier.contact}
                onChange={(e) => setNewSupplier(prev => ({ ...prev, contact: e.target.value }))}
                placeholder="Contact"
                className={`px-3 py-2 border rounded-lg text-sm ${inputClass}`}
              />
              <input
                type="text"
                value={newSupplier.gst}
                onChange={(e) => setNewSupplier(prev => ({ ...prev, gst: e.target.value }))}
                placeholder="GST No"
                className={`px-3 py-2 border rounded-lg text-sm ${inputClass}`}
              />
            </div>
            <button onClick={addSupplier} className="w-full px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 mb-4 flex items-center justify-center gap-2">
              <Plus className="w-4 h-4" /> Add Supplier
            </button>
            
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {suppliers.map(s => (
                <div key={s.id} className={`flex items-center justify-between p-3 rounded-lg ${isDarkMode ? 'bg-slate-700/50' : 'bg-gray-100'}`}>
                  <div>
                    <p className={`font-medium ${textClass}`}>{s.name}</p>
                    <p className={`text-sm ${labelClass}`}>{s.contact} | {s.gst}</p>
                  </div>
                  <button onClick={async () => { await axios.delete(`${API}/suppliers/${s.id}`); loadData(); }} className="p-1 text-red-400 hover:bg-red-500/20 rounded">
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
              <button onClick={addItem} className="px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600">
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
          // Persist any newly-typed Fit / Brand / Colour into the app-settings
          // `masters` slice so they appear as dropdown suggestions immediately
          // (this device) and on every other device after the settings sync.
          recordMasters({ brand: ri.brand, fit: ri.fit, colour: ri.colour });
          if (wizardEditIndex >= 0) {
            setFormData(prev => {
              const ri_list = [...prev.ref_items];
              ri_list[wizardEditIndex] = ri;
              return recomputeInvoiceTotals({ ...prev, ref_items: ri_list });
            });
          } else {
            setFormData(prev => {
              const { items, mergedIndex } = mergeOrAppendRefItem(prev.ref_items, ri);
              if (mergedIndex >= 0) {
                const merged = items[mergedIndex];
                const mergedQty = Object.values(merged.sizes || {}).reduce((s, q) => s + (Number(q) || 0), 0) || Number(merged.qty || 0);
                setTimeout(() => alert(`Merged into existing line "${merged.item}" — qty is now ${mergedQty}.`), 0);
              }
              return recomputeInvoiceTotals({ ...prev, ref_items: items });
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
      />

      {/* Barcode Viewer Modal */}
      <BarcodeViewer
        open={viewerOpen}
        onClose={() => { setViewerOpen(false); setViewerAutoPrint(false); }}
        purchase={viewerPurchase}
        source="purchase"
        isDarkMode={isDarkMode}
        autoPrint={viewerAutoPrint}
      />
    </AppWrapper>
  );
};

// Export components for other files
export { LoginScreen, Dashboard, AppWrapper, PurchaseApp, API };
export { confirmAction } from './components/ConfirmDialog';

// ==================== MAIN APP ====================
function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [role, setRole] = useState('admin');
  const [currentApp, setCurrentApp] = useState(null);
  const [navParams, setNavParams] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  // Initialise theme from Settings (defaults to LIGHT). Reads localStorage at
  // mount time so the very first paint matches what the shopkeeper saved.
  const [isDarkMode, setIsDarkMode] = useState(() => {
    try {
      const raw = localStorage.getItem('rsolns_settings_v1');
      const def = (raw && JSON.parse(raw)?.display?.defaultTheme) || 'light';
      return def === 'dark';
    } catch {
      return false;
    }
  });

  // Pull auth + tax settings from the server at boot so password / GST
  // changes made on another device immediately apply here.
  useEffect(() => {
    loadSettingsFromServer().catch(() => { /* offline — fall back to localStorage */ });
  }, []);

  // Ctrl+K / Cmd+K opens the Global Search palette anywhere in the app
  // (including from the Login screen, since search itself requires no auth
  // but is gated by the isLoggedIn flag below).
  useEffect(() => {
    const onKey = (e) => {
      const k = (e.key || '').toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'k') {
        if (!isLoggedIn) return;
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isLoggedIn]);

  const toggleTheme = () => setIsDarkMode(!isDarkMode);

  // Lazy load other app components
  const COPurchaseApp = React.lazy(() => import('./apps/COPurchaseApp'));
  const DailyBusinessApp = React.lazy(() => import('./apps/DailyBusinessApp'));
  const EmployeeApp = React.lazy(() => import('./apps/EmployeeApp'));
  const GREntryApp = React.lazy(() => import('./apps/GREntryApp'));
  const BillingApp = React.lazy(() => import('./apps/BillingApp'));
  const StockReportApp = React.lazy(() => import('./apps/StockReportApp'));
  const GSTFilingApp = React.lazy(() => import('./apps/GSTFilingApp'));
  const RemindersApp = React.lazy(() => import('./apps/RemindersApp'));
  const CalendarApp = React.lazy(() => import('./apps/CalendarApp'));
  const CarryStockApp = React.lazy(() => import('./apps/CarryStockApp'));
  const SaleMarkdownApp = React.lazy(() => import('./apps/SaleMarkdownApp'));
  const SettingsApp = React.lazy(() => import('./apps/SettingsApp'));
  const PerformanceApp = React.lazy(() => import('./apps/PerformanceApp'));

  const handleLogout = () => {
    setIsLoggedIn(false);
    setRole('admin');
    setCurrentApp(null);
    setNavParams(null);
  };

  // Cross-app deep link: GR Entry → Purchase / CO Purchase reports tab with a row highlighted.
  const handleOpenApp = (appId, params = null) => {
    setNavParams(params);
    setCurrentApp(appId);
  };

  if (!isLoggedIn) {
    return (
      <>
        <LoginScreen
          onLogin={(r) => {
            setRole(r);
            setIsLoggedIn(true);
            if (r === 'cashier') setCurrentApp('billing');
            if (r === 'purchase') setCurrentApp('purchase');
          }}
          isDarkMode={isDarkMode}
        />
        <Toaster richColors position="top-right" theme={isDarkMode ? 'dark' : 'light'} />
        <ConfirmDialogHost isDarkMode={isDarkMode} />
      </>
    );
  }

  // Cashier is locked to billing app; Purchase role is locked to the Purchase
  // app — "back" logs them out instead of showing the Dashboard.
  const handleBack = () => {
    if (role === 'cashier' || role === 'purchase') {
      handleLogout();
    } else {
      setCurrentApp(null);
      setNavParams(null);
    }
  };

  // Global Search → navigate to the right app/tab/record.
  const handleSearchJump = (payload) => {
    if (!payload?.app) return;
    setNavParams(payload);
    setCurrentApp(payload.app);
  };

  const Shell = (
    <>
      {!currentApp ? (
        <Dashboard onLogout={handleLogout} onSelectApp={(id) => { setNavParams(null); setCurrentApp(id); }} isDarkMode={isDarkMode} toggleTheme={toggleTheme} />
      ) : (
        <React.Suspense fallback={<div className={`min-h-screen flex items-center justify-center ${isDarkMode ? 'bg-slate-900 text-white' : 'bg-gray-100 text-gray-800'}`}>Loading...</div>}>
          {currentApp === 'purchase' && <PurchaseApp onBack={handleBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme} initialAction={navParams} />}
          {currentApp === 'co-purchase' && <AppLock app="copurchase" title="CO Purchase App" onBack={handleBack}><COPurchaseApp onBack={handleBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme} initialAction={navParams} /></AppLock>}
          {currentApp === 'daily' && <AppLock app="daily" title="Daily Business" onBack={handleBack}><DailyBusinessApp onBack={handleBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme} /></AppLock>}
          {currentApp === 'employee' && <EmployeeApp onBack={handleBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme} initialAction={navParams} />}
          {currentApp === 'gr-entry' && <GREntryApp onBack={handleBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme} onOpenApp={handleOpenApp} />}
          {currentApp === 'billing' && <BillingApp onBack={handleBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme} backLabel={role === 'cashier' ? 'Logout' : 'Back'} initialAction={navParams} />}
          {currentApp === 'settings' && <SettingsApp onBack={handleBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme} />}
          {currentApp === 'stockreport' && <StockReportApp onBack={handleBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme} />}
          {currentApp === 'gst-filing' && (
            <AppWrapper appId="gst-filing" onBack={handleBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme}>
              <GSTFilingApp isDarkMode={isDarkMode} />
            </AppWrapper>
          )}
          {currentApp === 'reminders' && (
            <AppWrapper appId="reminders" onBack={handleBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme}>
              <RemindersApp isDarkMode={isDarkMode} />
            </AppWrapper>
          )}
          {currentApp === 'sale' && (
            <AppWrapper appId="sale" onBack={handleBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme}>
              <SaleMarkdownApp isDarkMode={isDarkMode} />
            </AppWrapper>
          )}
          {currentApp === 'carry' && (
            <AppWrapper appId="carry" onBack={handleBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme}>
              <CarryStockApp isDarkMode={isDarkMode} />
            </AppWrapper>
          )}
          {currentApp === 'calendar' && (
            <AppWrapper appId="calendar" onBack={handleBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme}>
              <CalendarApp isDarkMode={isDarkMode} />
            </AppWrapper>
          )}
          {currentApp === 'performance' && <PerformanceApp onBack={handleBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme} />}
        </React.Suspense>
      )}
      {isLoggedIn && <AlertCenter api={API} />}
      <GlobalSearch
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onJump={handleSearchJump}
        isDarkMode={isDarkMode}
        apiBase={API}
      />
      <Toaster richColors position="top-right" theme={isDarkMode ? 'dark' : 'light'} />
      <ConfirmDialogHost isDarkMode={isDarkMode} />
    </>
  );

  return Shell;
}

export default App;
