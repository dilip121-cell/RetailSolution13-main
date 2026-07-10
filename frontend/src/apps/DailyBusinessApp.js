import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { 
  Plus, Save, X, ChevronLeft, ChevronRight, Trash2, Search,
  Calendar, FileText, BarChart3, Settings, DollarSign, TrendingUp,
  Wallet, Users, Boxes, RefreshCw, Download, Upload
} from 'lucide-react';
import { Chart as ChartJS, ArcElement, Tooltip, Legend, CategoryScale, LinearScale, BarElement, Title } from 'chart.js';
import { Pie, Bar } from 'react-chartjs-2';
import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import { AppWrapper, API } from '../App';
import { THEME, styleHeaderRow, styleTotalRow, addTitleBlock, saveWorkbook } from '../utils/exportUtils';

ChartJS.register(ArcElement, Tooltip, Legend, CategoryScale, LinearScale, BarElement, Title);

const DailyBusinessApp = ({ onBack, isDarkMode, toggleTheme }) => {
  const [activeTab, setActiveTab] = useState('daily');
  const [dailyEntries, setDailyEntries] = useState([]);
  const [expenseCategories, setExpenseCategories] = useState([]);
  const [creditors, setCreditors] = useState([]);
  const [stockReport, setStockReport] = useState([]);
  const [stockFilter, setStockFilter] = useState('');
  const [poPayments, setPoPayments] = useState([]);
  const [coPurchasesAll, setCoPurchasesAll] = useState([]);
  
  const today = new Date().toISOString().split('T')[0];
  const [currentDate, setCurrentDate] = useState(today);
  const [isExistingEntry, setIsExistingEntry] = useState(false);
  
  // Auto-fetched purchase totals
  const [poPurchaseTotal, setPoPurchaseTotal] = useState(0);
  const [coPurchaseTotal, setCoPurchaseTotal] = useState(0);
  // Computed Net Revenue (Sales − Sale Returns) for the currently selected
  // date — feeds the Day Sale box as its default value but the box stays
  // freely editable so the cashier can override (e.g. add cash sales that
  // bypassed the POS).
  const [netRevenueForDate, setNetRevenueForDate] = useState(0);
  
  const [formData, setFormData] = useState({
    date: currentDate,
    opening_balance: 0,
    day_sale: 0,
    creditors_amt_left: 0,
    purchase: 0,
    co_purchase: 0,
    expenses: [],
    creditors_amt_right: 0,
    closing_balance: 0,
    holiday: false,
    days_to_advance: 1
  });
  
  const [newExpense, setNewExpense] = useState({ type: '', amount: 0, description: '', category: 'Shop' });
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [newCategory, setNewCategory] = useState({ name: '', group: 'Shop' });
  const [newCreditor, setNewCreditor] = useState({ name: '', phone: '', amount: 0 });
  const [dateFilter, setDateFilter] = useState({ from: '', to: '' });

  const tabs = [
    { id: 'daily', name: 'Daily Report', icon: Calendar },
    { id: 'monthly', name: 'Monthly Report', icon: FileText },
    { id: 'expenses', name: 'Expenses', icon: DollarSign },
    { id: 'creditors', name: 'Creditors', icon: Users },
    { id: 'performance', name: 'Performance', icon: BarChart3 },
    { id: 'master', name: 'Expense Master', icon: Settings },
  ];

  const loadData = useCallback(async () => {
    try {
      const [entriesRes, categoriesRes, creditorsRes, paymentsRes, coPurchasesRes] = await Promise.all([
        axios.get(`${API}/daily-entries`),
        axios.get(`${API}/expense-categories`),
        axios.get(`${API}/creditors`),
        axios.get(`${API}/payments`),
        axios.get(`${API}/co-purchases`)
      ]);
      setDailyEntries(entriesRes.data);
      setExpenseCategories(categoriesRes.data);
      setCreditors(creditorsRes.data);
      setPoPayments(paymentsRes.data);
      setCoPurchasesAll(coPurchasesRes.data);
    } catch (err) {
      console.error('Error loading data:', err);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Fetch PO and CO purchase totals for the selected date
  const fetchPurchaseTotals = useCallback(async (date) => {
    try {
      const [purchasesRes, coPurchasesRes] = await Promise.all([
        axios.get(`${API}/purchases`),
        axios.get(`${API}/co-purchases`)
      ]);
      
      // Filter PO purchases by date and sum net amounts
      const poPurchases = purchasesRes.data.filter(p => p.invoice_date === date);
      const poTotal = poPurchases.reduce((sum, p) => sum + (p.net || 0), 0);
      setPoPurchaseTotal(poTotal);
      
      // Filter CO purchases by date and sum final amounts
      const coPurchases = coPurchasesRes.data.filter(p => p.date === date);
      const coTotal = coPurchases.reduce((sum, p) => sum + ((p.final_amount || 0) - (p.discount || 0)), 0);
      setCoPurchaseTotal(coTotal);
      
      // Update formData with fetched values
      setFormData(prev => ({
        ...prev,
        purchase: poTotal,
        co_purchase: coTotal
      }));
    } catch (err) {
      console.error('Error fetching purchase totals:', err);
    }
  }, []);

  // Computes Net Revenue for a date by walking the same /sales and
  // /sale-returns collections that the Sales History screen reads, so the
  // two views are always in sync. Returns a number (sales − returns).
  const computeNetRevenueForDate = useCallback(async (date) => {
    try {
      const [salesRes, returnsRes] = await Promise.all([
        axios.get(`${API}/sales`),
        axios.get(`${API}/sale-returns`),
      ]);
      const billDate = (s) => (s.date || (s.created_at || '').slice(0, 10) || '');
      const salesSum = (salesRes.data || [])
        .filter(s => billDate(s) === date)
        .reduce((t, s) => t + Number(s.total || 0), 0);
      const returnsSum = (returnsRes.data || [])
        .filter(r => billDate(r) === date)
        // sale_return docs store the refunded amount on `sell_price` (the
        // at-sale price, post-discount). `amount`/`total` aren't present;
        // we keep them as last-ditch fallbacks.
        .reduce((t, r) => t + Math.abs(Number(r.sell_price || r.amount || r.total || 0)), 0);
      return Math.round((salesSum - returnsSum) * 100) / 100;
    } catch (err) {
      console.error('Error computing net revenue for', date, err);
      return 0;
    }
  }, []);

  const loadDailyEntry = useCallback(async (date) => {
    try {
      // Compute the Net Revenue for this date up-front so we can pre-fill the
      // Day Sale box (and keep it visible as a hint next to the input).
      const net = await computeNetRevenueForDate(date);
      setNetRevenueForDate(net);
      const res = await axios.get(`${API}/daily-entries/${date}`);
      if (res.data) {
        setFormData({
          ...res.data,
          // If the saved entry has no day_sale yet, seed it with the live
          // Net Revenue so the cashier doesn't have to re-type it. A previously
          // edited non-zero value is preserved.
          day_sale: Number(res.data.day_sale || 0) || net,
          creditors_amt_left: res.data.creditors_amt_left || res.data.creditors_amount || 0,
          creditors_amt_right: res.data.creditors_amt_right || 0,
          days_to_advance: res.data.days_to_advance || 1
        });
        setIsExistingEntry(true);
      } else {
        // Get previous day's closing balance
        const prevDate = new Date(date);
        prevDate.setDate(prevDate.getDate() - 1);
        const prevRes = await axios.get(`${API}/daily-entries/${prevDate.toISOString().split('T')[0]}`);
        const openingBalance = prevRes.data?.closing_balance || 0;
        
        setFormData({
          date,
          opening_balance: openingBalance,
          day_sale: net, // pre-fill with Net Revenue for that date
          creditors_amt_left: 0,
          purchase: 0,
          co_purchase: 0,
          expenses: [],
          creditors_amt_right: 0,
          closing_balance: 0,
          holiday: false,
          days_to_advance: 1
        });
        setIsExistingEntry(false);
      }
      // Fetch purchase totals for this date
      await fetchPurchaseTotals(date);
    } catch (err) {
      console.error('Error loading entry:', err);
    }
  }, [fetchPurchaseTotals, computeNetRevenueForDate]);

  useEffect(() => {
    loadDailyEntry(currentDate);
  }, [currentDate, loadDailyEntry]);

  const loadStockReport = async (filter = '') => {
    try {
      const url = filter ? `${API}/stock-report?item_filter=${encodeURIComponent(filter)}` : `${API}/stock-report`;
      const res = await axios.get(url);
      setStockReport(res.data);
    } catch (err) {
      console.error('Error loading stock report:', err);
    }
  };

  useEffect(() => {
    if (activeTab === 'stock') {
      loadStockReport(stockFilter);
    }
  }, [activeTab, stockFilter]);

  // Calculations
  const totalPurchase = (formData.purchase || 0) + (formData.co_purchase || 0);
  const totalExpenses = formData.expenses.reduce((sum, e) => sum + (e.amount || 0), 0);
  const totalLeft = (formData.opening_balance || 0) + (formData.day_sale || 0) + (formData.creditors_amt_left || 0);
  const totalRight = totalExpenses + (formData.creditors_amt_right || 0) + (formData.closing_balance || 0);
  const difference = totalLeft - totalRight;

  const saveEntry = async () => {
    try {
      // Include the fetched purchase amounts when saving
      const dataToSave = {
        ...formData,
        purchase: poPurchaseTotal,
        co_purchase: coPurchaseTotal
      };
      await axios.post(`${API}/daily-entries`, dataToSave);
      loadData();
      setIsExistingEntry(true);
      alert('Entry saved!');
    } catch (err) {
      alert('Error saving entry');
    }
  };

  const navigateDate = (direction) => {
    const date = new Date(currentDate);
    date.setDate(date.getDate() + direction);
    setCurrentDate(date.toISOString().split('T')[0]);
  };

  const addExpense = () => {
    if (!newExpense.type || !newExpense.amount) return;
    // Find the category to get its group
    const categoryInfo = expenseCategories.find(c => c.name === newExpense.type);
    const expenseGroup = categoryInfo?.group || 'Shop';
    
    setFormData(prev => ({
      ...prev,
      expenses: [...prev.expenses, { ...newExpense, category: expenseGroup }]
    }));
    setNewExpense({ type: '', amount: 0, description: '', category: 'Shop' });
    setShowAddExpense(false);
  };

  const removeExpense = (index) => {
    setFormData(prev => ({
      ...prev,
      expenses: prev.expenses.filter((_, i) => i !== index)
    }));
  };

  const addCategory = async () => {
    if (!newCategory.name) return;
    try {
      await axios.post(`${API}/expense-categories`, newCategory);
      loadData();
      setNewCategory({ name: '', group: 'Shop' });
    } catch (err) {
      alert('Error adding category');
    }
  };

  const addCreditor = async () => {
    if (!newCreditor.name) return;
    try {
      await axios.post(`${API}/creditors`, newCreditor);
      loadData();
      setNewCreditor({ name: '', phone: '', amount: 0 });
    } catch (err) {
      alert('Error adding creditor');
    }
  };

  const getMonthlyData = () => {
    let filtered = dailyEntries;
    if (dateFilter.from) filtered = filtered.filter(e => e.date >= dateFilter.from);
    if (dateFilter.to) filtered = filtered.filter(e => e.date <= dateFilter.to);
    
    // Sort by date to get first and last day
    const sortedEntries = [...filtered].sort((a, b) => a.date.localeCompare(b.date));
    
    const totals = {
      sales: 0,
      purchases: 0,
      coPurchases: 0,
      expenses: 0,
      shopExpenses: 0,
      personalExpenses: 0,
      runningExpenses: 0,
      days: filtered.length,
      openingBalance: sortedEntries.length > 0 ? (sortedEntries[0].opening_balance || 0) : 0,
      closingBalance: sortedEntries.length > 0 ? (sortedEntries[sortedEntries.length - 1].closing_balance || 0) : 0,
      allExpenses: [], // Collect all expenses for the period
      personalExpensesByType: {}, // Group personal expenses by type
      expensesByType: {}, // Group ALL expenses by type with totals
      shopExpensesByType: {}, // Group shop expenses by type
      runningExpensesByType: {} // Group running expenses by type
    };
    
    filtered.forEach(e => {
      totals.sales += e.day_sale || 0;
      totals.purchases += e.purchase || 0;
      totals.coPurchases += e.co_purchase || 0;
      (e.expenses || []).forEach(exp => {
        const amount = exp.amount || 0;
        totals.expenses += amount;
        
        // Group by type (for all expenses)
        if (!totals.expensesByType[exp.type]) {
          totals.expensesByType[exp.type] = { amount: 0, category: exp.category || 'Shop' };
        }
        totals.expensesByType[exp.type].amount += amount;
        
        if (exp.category === 'Personal') {
          totals.personalExpenses += amount;
          // Group by type
          if (!totals.personalExpensesByType[exp.type]) {
            totals.personalExpensesByType[exp.type] = 0;
          }
          totals.personalExpensesByType[exp.type] += amount;
        } else if (exp.category === 'Running') {
          totals.runningExpenses += amount;
          // Group by type
          if (!totals.runningExpensesByType[exp.type]) {
            totals.runningExpensesByType[exp.type] = 0;
          }
          totals.runningExpensesByType[exp.type] += amount;
        } else {
          totals.shopExpenses += amount;
          // Group by type
          if (!totals.shopExpensesByType[exp.type]) {
            totals.shopExpensesByType[exp.type] = 0;
          }
          totals.shopExpensesByType[exp.type] += amount;
        }
        // Add to allExpenses with date
        totals.allExpenses.push({ ...exp, date: e.date });
      });
    });
    
    // Total Purchase = PO + CO
    totals.totalPurchase = totals.purchases + totals.coPurchases;
    // Final Total (Left side) = Total Expenses + Closing Balance
    totals.finalTotal = totals.expenses + totals.closingBalance;
    
    return totals;
  };

  // Calculate upcoming dates and their purchase totals based on days_to_advance
  const getUpcomingDatesData = useCallback(async () => {
    const days = formData.days_to_advance || 1;
    const dates = [];
    const startDate = new Date(currentDate);
    
    for (let i = 0; i < days; i++) {
      const date = new Date(startDate);
      date.setDate(startDate.getDate() + i);
      dates.push(date.toISOString().split('T')[0]);
    }
    
    return dates;
  }, [currentDate, formData.days_to_advance]);

  const [upcomingDates, setUpcomingDates] = useState([]);
  const [upcomingPurchaseTotal, setUpcomingPurchaseTotal] = useState(0);

  // Update upcoming dates when days_to_advance or currentDate changes
  useEffect(() => {
    const calculateUpcomingData = async () => {
      const days = formData.days_to_advance || 1;
      const dates = [];
      const startDate = new Date(currentDate);
      
      for (let i = 0; i < days; i++) {
        const date = new Date(startDate);
        date.setDate(startDate.getDate() + i);
        dates.push(date.toISOString().split('T')[0]);
      }
      
      setUpcomingDates(dates);
      
      // Fetch purchase totals for these dates
      try {
        const [purchasesRes, coPurchasesRes] = await Promise.all([
          axios.get(`${API}/purchases`),
          axios.get(`${API}/co-purchases`)
        ]);
        
        let totalPO = 0;
        let totalCO = 0;
        
        dates.forEach(date => {
          // PO purchases
          const poPurchases = purchasesRes.data.filter(p => p.invoice_date === date);
          totalPO += poPurchases.reduce((sum, p) => sum + (p.net || 0), 0);
          
          // CO purchases
          const coPurchases = coPurchasesRes.data.filter(p => p.date === date);
          totalCO += coPurchases.reduce((sum, p) => sum + ((p.final_amount || 0) - (p.discount || 0)), 0);
        });
        
        setUpcomingPurchaseTotal(totalPO + totalCO);
      } catch (err) {
        console.error('Error fetching upcoming purchase totals:', err);
      }
    };
    
    calculateUpcomingData();
  }, [currentDate, formData.days_to_advance]);

  // Performance calculations - ONLY Running expenses
  const getPerformanceData = () => {
    const monthly = getMonthlyData();
    const totalPurchasesCalc = monthly.purchases + monthly.coPurchases;

    // Total Payments = PO payments + CO purchase payments within the selected date range
    const inRange = (d) => {
      if (!d) return false;
      if (dateFilter.from && d < dateFilter.from) return false;
      if (dateFilter.to && d > dateFilter.to) return false;
      return true;
    };
    const poPaid = poPayments
      .filter(p => inRange(p.payment_date))
      .reduce((sum, p) => sum + (p.amount || 0), 0);
    const coPaid = coPurchasesAll
      .filter(c => (c.payment_status === 'Paid') && inRange(c.payment_date))
      .reduce((sum, c) => sum + ((c.final_amount || 0) - (c.discount || 0)), 0);
    const totalPayments = poPaid + coPaid;

    // New profit definitions per requirement:
    // Gross Profit = Sales - Total Payments
    // Net Profit   = Gross Profit - Running Expenses
    const grossProfit = monthly.sales - totalPayments;
    const netProfit = grossProfit - monthly.runningExpenses;

    const safePct = (num) => monthly.sales > 0 ? (num / monthly.sales) * 100 : 0;

    return {
      ...monthly,
      totalPurchases: totalPurchasesCalc,
      totalPayments,
      poPaid,
      coPaid,
      grossProfit,
      netProfit,
      grossMargin: safePct(grossProfit),
      netProfitMargin: safePct(netProfit),
      expenseRatio: safePct(monthly.runningExpenses),
      purchaseRatio: safePct(totalPayments),
      // Kept for backward compatibility with AI insight payload
      profit: netProfit,
      profitMargin: safePct(netProfit)
    };
  };

  // Export Monthly Report data to Excel — mirrors the on-screen Outflow/Inflow layout
  const exportMonthlyToExcel = async () => {
    const m = getMonthlyData();
    const fmt = (n) => Number(n || 0);
    const totalInflow = m.openingBalance + m.sales;
    const difference = totalInflow - m.finalTotal;
    const expenseEntries = Object.entries(m.expensesByType);

    // Create workbook with ExcelJS for styling
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Finance Hub';
    workbook.created = new Date();
    const sheet = workbook.addWorksheet('Monthly Report', {
      pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true }
    });

    // Set column widths
    sheet.columns = [
      { width: 26 }, { width: 22 }, { width: 16 },
      { width: 3 },
      { width: 28 }, { width: 16 }
    ];

    // Title block (spans full width)
    addTitleBlock(sheet, 'MONTHLY BUSINESS REPORT', `From: ${dateFilter.from || 'All'}   To: ${dateFilter.to || 'All'}`, 6);

    // Section headers: OUTFLOW (left) | INFLOW (right)
    const sectionRow = sheet.addRow(['OUTFLOW', '', '', '', 'INFLOW', '']);
    sheet.mergeCells(sectionRow.number, 1, sectionRow.number, 3);
    sheet.mergeCells(sectionRow.number, 5, sectionRow.number, 6);
    [1, 5].forEach(col => {
      const cell = sectionRow.getCell(col);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: col === 1 ? THEME.danger : THEME.success } };
      cell.font = { bold: true, color: { argb: THEME.headerText }, size: 12 };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });
    sectionRow.height = 24;

    // Helper to add a left+right paired row with styling
    const labelFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: THEME.lightGray } };
    const amountFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
    const border = {
      top: { style: 'thin', color: { argb: THEME.mediumGray } },
      bottom: { style: 'thin', color: { argb: THEME.mediumGray } },
      left: { style: 'thin', color: { argb: THEME.mediumGray } },
      right: { style: 'thin', color: { argb: THEME.mediumGray } }
    };

    const addPaired = (leftLabel, leftValue, rightLabel, rightValue, opts = {}) => {
      const row = sheet.addRow([leftLabel || '', '', leftValue !== undefined ? leftValue : '', '', rightLabel || '', rightValue !== undefined ? rightValue : '']);
      [1, 5].forEach(col => {
        const c = row.getCell(col);
        c.font = { bold: opts.bold || false, color: { argb: opts.color || THEME.darkGray }, size: 10 };
        c.fill = labelFill;
        c.border = border;
      });
      [3, 6].forEach(col => {
        const c = row.getCell(col);
        c.numFmt = '₹#,##0.00';
        c.alignment = { horizontal: 'right' };
        c.font = { bold: opts.bold || false, color: { argb: opts.color || THEME.darkGray }, size: 10 };
        c.fill = amountFill;
        c.border = border;
      });
      row.height = 20;
      return row;
    };

    // Build paired rows
    addPaired('To Purchase:', fmt(m.totalPurchase), 'Opening Balance:', fmt(m.openingBalance));
    addPaired(`   (PO: ₹${fmt(m.purchases).toFixed(2)} + CO: ₹${fmt(m.coPurchases).toFixed(2)})`, '', '   (First day of period)', '');
    sheet.addRow([]);

    // Expenses section header
    const expHeader = sheet.addRow(['Expenses (Totals by Type):', '', '', '', 'Total Sales:', fmt(m.sales)]);
    [1, 5].forEach(col => {
      const c = expHeader.getCell(col);
      c.font = { bold: true, color: { argb: THEME.primary }, size: 11 };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: THEME.lightGray } };
      c.border = border;
    });
    expHeader.getCell(6).numFmt = '₹#,##0.00';
    expHeader.getCell(6).alignment = { horizontal: 'right' };
    expHeader.getCell(6).font = { bold: true, color: { argb: THEME.success }, size: 11 };
    expHeader.getCell(6).fill = amountFill;
    expHeader.getCell(6).border = border;
    expHeader.height = 22;

    // Expense header row (Category, Type, Amount on left)
    const expColHeader = sheet.addRow(['Category', 'Type', 'Amount', '', '', '']);
    [1, 2, 3].forEach(col => {
      const c = expColHeader.getCell(col);
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: THEME.primary } };
      c.font = { bold: true, color: { argb: THEME.headerText }, size: 10 };
      c.alignment = { horizontal: 'center', vertical: 'middle' };
      c.border = border;
    });
    expColHeader.height = 20;

    // Expense entries
    if (expenseEntries.length === 0) {
      sheet.addRow(['—', 'No expenses in this period', '', '', '', '']);
    } else {
      expenseEntries.forEach(([type, data], idx) => {
        const catLabel = data.category === 'Personal' ? 'P (Personal)'
                      : data.category === 'Running' ? 'R (Running)'
                      : 'S (Shop)';
        const bgColor = data.category === 'Personal' ? THEME.warningBg
                      : data.category === 'Running' ? THEME.successBg
                      : (idx % 2 === 0 ? THEME.lightGray : 'FFFFFFFF');
        const fontColor = data.category === 'Personal' ? THEME.warning
                       : data.category === 'Running' ? THEME.success
                       : THEME.darkGray;
        const row = sheet.addRow([catLabel, type, fmt(data.amount), '', '', '']);
        [1, 2, 3].forEach(col => {
          const c = row.getCell(col);
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgColor } };
          c.font = { color: { argb: fontColor }, size: 10, bold: col === 1 };
          c.border = border;
        });
        row.getCell(3).numFmt = '₹#,##0.00';
        row.getCell(3).alignment = { horizontal: 'right' };
        row.height = 20;
      });
    }
    sheet.addRow([]);

    // Total Expenses row
    const totalExpRow = sheet.addRow(['Total Expenses:', '', fmt(m.expenses), '', `TOTAL INFLOW (Opening + Sales):`, fmt(totalInflow)]);
    [1, 5].forEach(col => {
      const c = totalExpRow.getCell(col);
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: col === 1 ? THEME.danger : THEME.success } };
      c.font = { bold: true, color: { argb: THEME.headerText }, size: 11 };
      c.border = border;
    });
    [3, 6].forEach(col => {
      const c = totalExpRow.getCell(col);
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: col === 3 ? THEME.dangerBg : THEME.successBg } };
      c.font = { bold: true, color: { argb: col === 3 ? THEME.danger : THEME.success }, size: 11 };
      c.numFmt = '₹#,##0.00';
      c.alignment = { horizontal: 'right' };
      c.border = border;
    });
    totalExpRow.height = 24;
    sheet.addRow([]);

    // Closing Balance + Summary
    addPaired('Closing Balance:', fmt(m.closingBalance), 'Summary', '', { bold: true, color: THEME.primary });
    addPaired('   (Last day of period)', '', 'Days in Period:', m.days);
    addPaired('', '', 'Shop Expenses:', fmt(m.shopExpenses));
    addPaired('', '', 'Personal Expenses:', fmt(m.personalExpenses));
    sheet.addRow([]);

    // FINAL TOTAL row
    const finalRow = sheet.addRow(['FINAL TOTAL (Expenses + Closing):', '', fmt(m.finalTotal), '', '', '']);
    sheet.mergeCells(finalRow.number, 1, finalRow.number, 2);
    [1, 3].forEach(col => {
      const c = finalRow.getCell(col);
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: THEME.accent } };
      c.font = { bold: true, color: { argb: THEME.headerText }, size: 12 };
      c.border = border;
    });
    finalRow.getCell(3).numFmt = '₹#,##0.00';
    finalRow.getCell(3).alignment = { horizontal: 'right' };
    finalRow.height = 26;

    // Difference row
    const diffRow = sheet.addRow([`Difference (Inflow − Final Total):`, '', fmt(difference), '', '', '']);
    sheet.mergeCells(diffRow.number, 1, diffRow.number, 2);
    [1, 3].forEach(col => {
      const c = diffRow.getCell(col);
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: difference >= 0 ? THEME.successBg : THEME.dangerBg } };
      c.font = { bold: true, color: { argb: difference >= 0 ? THEME.success : THEME.danger }, size: 11 };
      c.border = border;
    });
    diffRow.getCell(3).numFmt = '₹#,##0.00';
    diffRow.getCell(3).alignment = { horizontal: 'right' };
    diffRow.height = 24;

    // Personal Expenses Breakdown
    if (Object.keys(m.personalExpensesByType).length > 0) {
      sheet.addRow([]);
      const breakdownTitle = sheet.addRow(['Personal Expenses Breakdown (For Reference Only)', '', '', '', '', '']);
      sheet.mergeCells(breakdownTitle.number, 1, breakdownTitle.number, 6);
      const tc = breakdownTitle.getCell(1);
      tc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: THEME.warning } };
      tc.font = { bold: true, color: { argb: THEME.headerText }, size: 12 };
      tc.alignment = { horizontal: 'center', vertical: 'middle' };
      breakdownTitle.height = 24;

      const breakdownHeader = sheet.addRow(['Type', 'Amount', '', '', '', '']);
      [1, 2].forEach(col => {
        const c = breakdownHeader.getCell(col);
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: THEME.primary } };
        c.font = { bold: true, color: { argb: THEME.headerText }, size: 10 };
        c.alignment = { horizontal: 'center' };
        c.border = border;
      });
      breakdownHeader.height = 20;

      Object.entries(m.personalExpensesByType).forEach(([type, amount], idx) => {
        const row = sheet.addRow([type, fmt(amount), '', '', '', '']);
        [1, 2].forEach(col => {
          const c = row.getCell(col);
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 0 ? THEME.lightGray : 'FFFFFFFF' } };
          c.font = { color: { argb: THEME.darkGray }, size: 10 };
          c.border = border;
        });
        row.getCell(2).numFmt = '₹#,##0.00';
        row.getCell(2).alignment = { horizontal: 'right' };
      });

      const personalTotal = sheet.addRow(['Total Personal:', fmt(m.personalExpenses), '', '', '', '']);
      [1, 2].forEach(col => {
        const c = personalTotal.getCell(col);
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: THEME.warning } };
        c.font = { bold: true, color: { argb: THEME.headerText }, size: 11 };
        c.border = border;
      });
      personalTotal.getCell(2).numFmt = '₹#,##0.00';
      personalTotal.getCell(2).alignment = { horizontal: 'right' };
      personalTotal.height = 22;
    }

    // Freeze top rows
    sheet.views = [{ state: 'frozen', ySplit: 4 }];

    const fromStr = dateFilter.from || 'all';
    const toStr = dateFilter.to || 'all';
    await saveWorkbook(workbook, `monthly_report_${fromStr}_to_${toStr}.xlsx`);
  };

  // Save data to local file
  const saveDataToFile = () => {
    const dataToSave = {
      dailyEntries,
      expenseCategories,
      creditors,
      exportDate: new Date().toISOString(),
      version: '1.0'
    };
    const blob = new Blob([JSON.stringify(dataToSave, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `finance_hub_backup_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    alert('Data saved to file successfully!');
  };

  // Recall/Load data from local file
  const recallDataFromFile = (event) => {
    const file = event.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = JSON.parse(e.target.result);
        
        // Restore daily entries
        if (data.dailyEntries && data.dailyEntries.length > 0) {
          for (const entry of data.dailyEntries) {
            await axios.post(`${API}/daily-entries`, entry);
          }
        }
        
        // Restore expense categories
        if (data.expenseCategories && data.expenseCategories.length > 0) {
          for (const cat of data.expenseCategories) {
            await axios.post(`${API}/expense-categories`, { name: cat.name, group: cat.group });
          }
        }
        
        // Restore creditors
        if (data.creditors && data.creditors.length > 0) {
          for (const cred of data.creditors) {
            await axios.post(`${API}/creditors`, { name: cred.name, phone: cred.phone, amount: cred.amount });
          }
        }
        
        loadData();
        alert('Data restored successfully!');
      } catch (err) {
        console.error('Error loading file:', err);
        alert('Error loading file. Please check the file format.');
      }
    };
    reader.readAsText(file);
    event.target.value = ''; // Reset file input
  };

  const getDayName = (dateStr) => {
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return days[new Date(dateStr).getDay()];
  };

  const totalCreditorsAmount = creditors.reduce((s, c) => s + c.amount, 0);

  const chartData = {
    labels: ['Sales', 'Purchases', 'CO Purchases', 'Running Expenses', 'Shop Expenses', 'Personal Expenses'],
    datasets: [{
      data: [getMonthlyData().sales, getMonthlyData().purchases, getMonthlyData().coPurchases, getMonthlyData().runningExpenses, getMonthlyData().shopExpenses, getMonthlyData().personalExpenses],
      backgroundColor: ['#22c55e', '#3b82f6', '#8b5cf6', '#ec4899', '#ef4444', '#f97316'],
      borderWidth: 0
    }]
  };

  // Dynamic classes based on theme
  const cardClass = isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-gray-50 border-gray-300';
  const inputClass = isDarkMode ? 'bg-slate-700 border-slate-600 text-white' : 'bg-white border-gray-300 text-gray-900';
  const inputReadOnlyClass = isDarkMode ? 'bg-slate-600 border-slate-500 text-blue-400' : 'bg-blue-50 border-blue-200 text-blue-700';
  const labelClass = isDarkMode ? 'text-slate-400' : 'text-gray-600';
  const textClass = isDarkMode ? 'text-white' : 'text-gray-900';
  const tabBgClass = isDarkMode ? 'bg-slate-800/50' : 'bg-gray-100';
  const tabInactiveClass = isDarkMode ? 'text-slate-400 hover:bg-slate-700' : 'text-gray-600 hover:bg-gray-200';

  return (
    <AppWrapper appId="daily" onBack={onBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme}>
      {/* Tabs */}
      <div className={`flex flex-wrap gap-2 mb-6 ${tabBgClass} p-2 rounded-xl`}>
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-all ${activeTab === tab.id ? 'bg-purple-500 text-white' : tabInactiveClass}`}
          >
            <tab.icon className="w-4 h-4" />
            {tab.name}
          </button>
        ))}
      </div>

      {/* Daily Report Tab */}
      {activeTab === 'daily' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          {/* Header with Date */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2">
              <button onClick={() => navigateDate(-1)} className={`p-2 rounded-lg ${isDarkMode ? 'bg-slate-700 hover:bg-slate-600' : 'bg-gray-200 hover:bg-gray-300'}`}>
                <ChevronLeft className={`w-5 h-5 ${textClass}`} />
              </button>
              <input
                type="date"
                value={currentDate}
                onChange={(e) => setCurrentDate(e.target.value)}
                className={`px-4 py-2 border rounded-lg ${inputClass}`}
              />
              <button onClick={() => navigateDate(1)} className={`p-2 rounded-lg ${isDarkMode ? 'bg-slate-700 hover:bg-slate-600' : 'bg-gray-200 hover:bg-gray-300'}`}>
                <ChevronRight className={`w-5 h-5 ${textClass}`} />
              </button>
              <button 
                onClick={() => fetchPurchaseTotals(currentDate)} 
                className={`p-2 rounded-lg ${isDarkMode ? 'bg-blue-500/20 hover:bg-blue-500/30' : 'bg-blue-100 hover:bg-blue-200'}`}
                title="Refresh Purchase amounts from apps"
              >
                <RefreshCw className={`w-5 h-5 ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`} />
              </button>
            </div>
            <h2 className={`text-2xl font-bold ${textClass}`}>Daily Report</h2>
            <span className={`text-lg ${isDarkMode ? 'text-purple-400' : 'text-purple-600'}`}>{getDayName(currentDate)}</span>
          </div>

          {/* Two Column Layout - Matching Original */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            {/* Left Side - Balances & Sales */}
            <div className={`p-5 rounded-xl border ${cardClass}`}>
              <h3 className={`text-xl font-semibold mb-4 text-center ${isDarkMode ? 'text-purple-400' : 'text-purple-600'}`}>
                Balances & Sales
                <div className={`h-1 w-24 mx-auto mt-1 ${isDarkMode ? 'bg-purple-500' : 'bg-purple-400'} rounded`}></div>
              </h3>
              
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <label className={`font-medium ${labelClass}`}>Opening Balance:</label>
                  <input
                    type="number"
                    value={formData.opening_balance}
                    onChange={(e) => setFormData(prev => ({ ...prev, opening_balance: parseFloat(e.target.value) || 0 }))}
                    className={`w-40 px-3 py-2 border rounded-lg text-right ${inputClass}`}
                  />
                </div>
                
                <div className="flex items-center justify-between">
                  <div className="flex flex-col">
                    <label className={`font-medium ${labelClass}`}>Day Sale:</label>
                    <span className={`text-xs mt-0.5 ${isDarkMode ? 'text-emerald-400' : 'text-emerald-600'}`} data-testid="day-sale-net-hint">
                      Net Revenue (Sales − Returns): ₹{Number(netRevenueForDate || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      value={formData.day_sale}
                      onChange={(e) => setFormData(prev => ({ ...prev, day_sale: parseFloat(e.target.value) || 0 }))}
                      className={`w-40 px-3 py-2 border rounded-lg text-right ${inputClass}`}
                      data-testid="day-sale-input"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const net = await computeNetRevenueForDate(formData.date || currentDate);
                        setNetRevenueForDate(net);
                        setFormData(prev => ({ ...prev, day_sale: net }));
                      }}
                      title="Recalculate Day Sale from Sales History (Net = Sales − Returns)"
                      className={`p-2 rounded-lg ${isDarkMode ? 'bg-emerald-600/30 hover:bg-emerald-600/50 text-emerald-300' : 'bg-emerald-100 hover:bg-emerald-200 text-emerald-700'}`}
                      data-testid="day-sale-sync-btn"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                
                <div className="flex items-center justify-between">
                  <label className={`font-medium ${labelClass}`}>Creditors Amt.:</label>
                  <input
                    type="number"
                    value={formData.creditors_amt_left}
                    onChange={(e) => setFormData(prev => ({ ...prev, creditors_amt_left: parseFloat(e.target.value) || 0 }))}
                    className={`w-40 px-3 py-2 border rounded-lg text-right ${inputClass}`}
                  />
                </div>
                
                <div className="flex items-center justify-end">
                  <span className={`text-lg font-semibold ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`}>
                    Total Left: {totalLeft.toFixed(2)}
                  </span>
                </div>

                {/* Purchase and CoPurchase - Auto-fetched from apps */}
                <div className="grid grid-cols-2 gap-4 mt-4 pt-4 border-t border-dashed">
                  <div>
                    <label className={`block text-center font-medium mb-1 ${isDarkMode ? 'text-purple-400' : 'text-purple-600'}`}>Purchase</label>
                    <div className={`w-full px-3 py-2 border rounded-lg text-right font-medium ${inputReadOnlyClass}`}>
                      {poPurchaseTotal.toFixed(2)}
                    </div>
                    <p className={`text-xs text-center mt-1 ${labelClass}`}>From PO App</p>
                  </div>
                  <div>
                    <label className={`block text-center font-medium mb-1 ${isDarkMode ? 'text-purple-400' : 'text-purple-600'}`}>CoPurchase</label>
                    <div className={`w-full px-3 py-2 border rounded-lg text-right font-medium ${inputReadOnlyClass}`}>
                      {coPurchaseTotal.toFixed(2)}
                    </div>
                    <p className={`text-xs text-center mt-1 ${labelClass}`}>From CO App</p>
                  </div>
                </div>
                
                <div className="flex items-center justify-between pt-2">
                  <label className={`font-medium ${labelClass}`}>Total Purchase:</label>
                  <span className={`text-lg font-semibold ${textClass}`}>{totalPurchase.toFixed(2)}</span>
                </div>
              </div>
            </div>

            {/* Right Side - Expenses & Creditors */}
            <div className={`p-5 rounded-xl border ${cardClass}`}>
              <h3 className={`text-xl font-semibold mb-4 text-center ${isDarkMode ? 'text-purple-400' : 'text-purple-600'}`}>
                Expenses & Creditors
                <div className={`h-1 w-24 mx-auto mt-1 ${isDarkMode ? 'bg-purple-500' : 'bg-purple-400'} rounded`}></div>
              </h3>
              
              <div className="space-y-4">
                {/* Add Expense Button */}
                <button
                  onClick={() => setShowAddExpense(!showAddExpense)}
                  className="w-full px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 flex items-center justify-center gap-2"
                >
                  <Plus className="w-5 h-5" /> Add Expense
                </button>

                {/* Add Expense Form */}
                {showAddExpense && (
                  <div className={`p-3 rounded-lg border ${isDarkMode ? 'bg-slate-700/50 border-slate-600' : 'bg-white border-gray-200'}`}>
                    <div className="flex gap-2 flex-wrap">
                      <select
                        value={newExpense.type}
                        onChange={(e) => setNewExpense(prev => ({ ...prev, type: e.target.value }))}
                        className={`flex-1 min-w-[120px] px-2 py-1 border rounded ${inputClass}`}
                      >
                        <option value="">Type</option>
                        {expenseCategories.map(c => (
                          <option key={c.id} value={c.name}>
                            {c.name} ({c.group})
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        value={newExpense.amount || ''}
                        onChange={(e) => setNewExpense(prev => ({ ...prev, amount: parseFloat(e.target.value) || 0 }))}
                        placeholder="Amt"
                        className={`w-20 px-2 py-1 border rounded ${inputClass}`}
                      />
                      <input
                        type="text"
                        value={newExpense.description}
                        onChange={(e) => setNewExpense(prev => ({ ...prev, description: e.target.value }))}
                        placeholder="Desc"
                        className={`flex-1 min-w-[100px] px-2 py-1 border rounded ${inputClass}`}
                      />
                      <button onClick={addExpense} className="px-3 py-1 bg-green-500 text-white rounded hover:bg-green-600">
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Expense List */}
                {formData.expenses.length > 0 && (
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {formData.expenses.map((exp, idx) => (
                      <div key={idx} className={`flex items-center justify-between p-2 rounded ${isDarkMode ? 'bg-slate-700/30' : 'bg-gray-100'}`}>
                        <div className="flex items-center gap-2">
                          <span className={`text-xs px-1.5 py-0.5 rounded ${exp.category === 'Personal' ? 'bg-orange-500/20 text-orange-500' : 'bg-red-500/20 text-red-500'}`}>
                            {exp.category === 'Personal' ? 'P' : 'S'}
                          </span>
                          <span className={`text-sm ${textClass}`}>{exp.type}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-red-500 font-medium">₹{exp.amount}</span>
                          <button onClick={() => removeExpense(idx)} className="text-red-400 hover:text-red-500">
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-end">
                  <span className={`text-lg font-semibold ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`}>
                    Total Expenses: {totalExpenses.toFixed(2)}
                  </span>
                </div>
                
                <div className="flex items-center justify-between">
                  <label className={`font-medium ${labelClass}`}>Creditors Amt.:</label>
                  <input
                    type="number"
                    value={formData.creditors_amt_right}
                    onChange={(e) => setFormData(prev => ({ ...prev, creditors_amt_right: parseFloat(e.target.value) || 0 }))}
                    className={`w-40 px-3 py-2 border rounded-lg text-right ${inputClass}`}
                  />
                </div>
                
                <div className="flex items-center justify-between">
                  <label className={`font-medium ${labelClass}`}>Closing Balance:</label>
                  <input
                    type="number"
                    value={formData.closing_balance}
                    onChange={(e) => setFormData(prev => ({ ...prev, closing_balance: parseFloat(e.target.value) || 0 }))}
                    className={`w-40 px-3 py-2 border rounded-lg text-right ${inputClass}`}
                  />
                </div>
                
                <div className="flex items-center justify-between">
                  <label className={`font-medium ${labelClass}`}>Holiday:</label>
                  <input
                    type="checkbox"
                    checked={formData.holiday}
                    onChange={(e) => setFormData(prev => ({ ...prev, holiday: e.target.checked }))}
                    className="w-5 h-5 rounded"
                  />
                </div>
                
                <div className="flex items-center justify-end">
                  <span className={`text-lg font-semibold ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`}>
                    Total Right: {totalRight.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Difference Bar */}
          <div className={`p-4 rounded-xl text-center mb-4 ${difference === 0 ? 'bg-green-100' : (difference > 0 ? 'bg-yellow-100' : 'bg-red-100')}`}>
            <span className={`text-xl font-bold ${difference === 0 ? 'text-green-700' : (difference > 0 ? 'text-yellow-700' : 'text-red-700')}`}>
              Difference: {difference.toFixed(2)}
            </span>
          </div>

          {/* Days to Advance and Save */}
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <label className={labelClass}>Number of days to advance after saving:</label>
                <input
                  type="number"
                  value={formData.days_to_advance}
                  onChange={(e) => setFormData(prev => ({ ...prev, days_to_advance: parseInt(e.target.value) || 1 }))}
                  className={`w-16 px-3 py-2 border rounded-lg text-center ${inputClass}`}
                  min="1"
                />
              </div>
              
              <div className="flex gap-3">
                {currentDate === today ? (
                  <button onClick={saveEntry} className="px-6 py-3 bg-purple-500 text-white rounded-lg hover:bg-purple-600 flex items-center gap-2">
                    <Save className="w-5 h-5" /> Save
                  </button>
                ) : (
                  <button onClick={saveEntry} className="px-6 py-3 bg-orange-500 text-white rounded-lg hover:bg-orange-600 flex items-center gap-2">
                    <RefreshCw className="w-5 h-5" /> {isExistingEntry ? 'Update' : 'Save'}
                  </button>
                )}
              </div>
            </div>

            {/* Upcoming Dates & Purchase Preview */}
            {formData.days_to_advance > 1 && (
              <div className={`p-4 rounded-xl border ${isDarkMode ? 'bg-blue-500/10 border-blue-500/30' : 'bg-blue-50 border-blue-200'}`}>
                <h4 className={`font-medium mb-2 ${isDarkMode ? 'text-blue-400' : 'text-blue-700'}`}>
                  Dates Included (Starting from {currentDate}):
                </h4>
                <div className="flex flex-wrap gap-2 mb-3">
                  {upcomingDates.map((date, idx) => (
                    <span 
                      key={idx} 
                      className={`px-3 py-1 rounded-full text-sm ${isDarkMode ? 'bg-blue-500/20 text-blue-300' : 'bg-blue-100 text-blue-700'}`}
                    >
                      {date}
                    </span>
                  ))}
                </div>
                <div className={`flex items-center justify-between pt-3 border-t ${isDarkMode ? 'border-blue-500/30' : 'border-blue-200'}`}>
                  <span className={labelClass}>Total Purchases for these {formData.days_to_advance} days:</span>
                  <span className={`text-xl font-bold ${isDarkMode ? 'text-blue-400' : 'text-blue-700'}`}>
                    ₹{upcomingPurchaseTotal.toFixed(2)}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Stock Report Tab */}
      {activeTab === 'stock' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <div className="flex items-center justify-between mb-6">
            <h2 className={`text-xl font-semibold flex items-center gap-2 ${textClass}`}>
              <Boxes className="w-6 h-6" />
              Stock Report (PO + CO Combined)
            </h2>
            <div className="flex items-center gap-2">
              <Search className={`w-5 h-5 ${labelClass}`} />
              <input
                type="text"
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value)}
                placeholder="Filter by item name..."
                className={`px-4 py-2 border rounded-lg w-64 ${inputClass}`}
              />
              <button
                onClick={() => loadStockReport(stockFilter)}
                className="px-4 py-2 bg-purple-500 text-white rounded-lg hover:bg-purple-600"
              >
                Search
              </button>
            </div>
          </div>

          {/* Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <div className={`p-4 rounded-lg ${isDarkMode ? 'bg-blue-500/20' : 'bg-blue-100'}`}>
              <p className={labelClass}>Total PO Qty</p>
              <p className={`text-2xl font-bold ${isDarkMode ? 'text-blue-400' : 'text-blue-700'}`}>{stockReport.reduce((s, r) => s + r.po_qty, 0).toFixed(2)}</p>
            </div>
            <div className={`p-4 rounded-lg ${isDarkMode ? 'bg-green-500/20' : 'bg-green-100'}`}>
              <p className={labelClass}>Total CO Qty</p>
              <p className={`text-2xl font-bold ${isDarkMode ? 'text-green-400' : 'text-green-700'}`}>{stockReport.reduce((s, r) => s + r.co_qty, 0).toFixed(2)}</p>
            </div>
            <div className={`p-4 rounded-lg ${isDarkMode ? 'bg-red-500/20' : 'bg-red-100'}`}>
              <p className={labelClass}>Total GR Qty</p>
              <p className={`text-2xl font-bold ${isDarkMode ? 'text-red-400' : 'text-red-700'}`}>{stockReport.reduce((s, r) => s + r.gr_qty, 0).toFixed(2)}</p>
            </div>
            <div className={`p-4 rounded-lg ${isDarkMode ? 'bg-purple-500/20' : 'bg-purple-100'}`}>
              <p className={labelClass}>Net Stock Qty</p>
              <p className={`text-2xl font-bold ${isDarkMode ? 'text-purple-400' : 'text-purple-700'}`}>{stockReport.reduce((s, r) => s + r.net_qty, 0).toFixed(2)}</p>
            </div>
          </div>

          {/* Stock Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className={`border-b ${isDarkMode ? 'text-slate-400 border-slate-700' : 'text-gray-600 border-gray-300'}`}>
                  <th className="text-left py-3 px-4">Item Name</th>
                  <th className="text-right py-3 px-4">PO Qty</th>
                  <th className="text-right py-3 px-4">PO Amount</th>
                  <th className="text-right py-3 px-4">CO Qty</th>
                  <th className="text-right py-3 px-4">CO Amount</th>
                  <th className="text-right py-3 px-4">Total Qty</th>
                  <th className="text-right py-3 px-4">Total Amount</th>
                  <th className="text-right py-3 px-4">GR Qty</th>
                  <th className="text-right py-3 px-4 font-bold">Net Qty</th>
                </tr>
              </thead>
              <tbody>
                {stockReport.length === 0 ? (
                  <tr>
                    <td colSpan="9" className={`text-center py-8 ${labelClass}`}>
                      No items found. Add items in Purchase or CO Purchase apps first.
                    </td>
                  </tr>
                ) : (
                  stockReport.map((item, idx) => (
                    <tr key={idx} className={`border-b ${isDarkMode ? 'text-white border-slate-700/50 hover:bg-slate-700/30' : 'text-gray-900 border-gray-200 hover:bg-gray-50'}`}>
                      <td className="py-3 px-4 font-medium">{item.item_name}</td>
                      <td className={`text-right py-3 px-4 ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`}>{item.po_qty.toFixed(2)}</td>
                      <td className={`text-right py-3 px-4 ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`}>₹{item.po_amount.toFixed(2)}</td>
                      <td className={`text-right py-3 px-4 ${isDarkMode ? 'text-green-400' : 'text-green-600'}`}>{item.co_qty.toFixed(2)}</td>
                      <td className={`text-right py-3 px-4 ${isDarkMode ? 'text-green-400' : 'text-green-600'}`}>₹{item.co_amount.toFixed(2)}</td>
                      <td className="text-right py-3 px-4 font-medium">{item.total_qty.toFixed(2)}</td>
                      <td className="text-right py-3 px-4">₹{item.total_amount.toFixed(2)}</td>
                      <td className={`text-right py-3 px-4 ${isDarkMode ? 'text-red-400' : 'text-red-600'}`}>{item.gr_qty.toFixed(2)}</td>
                      <td className={`text-right py-3 px-4 font-bold ${isDarkMode ? 'text-purple-400' : 'text-purple-600'}`}>{item.net_qty.toFixed(2)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {stockReport.length > 0 && (
                <tfoot>
                  <tr className={`font-bold ${isDarkMode ? 'text-white bg-slate-700/50' : 'text-gray-900 bg-gray-100'}`}>
                    <td className="py-3 px-4">TOTAL</td>
                    <td className={`text-right py-3 px-4 ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`}>{stockReport.reduce((s, r) => s + r.po_qty, 0).toFixed(2)}</td>
                    <td className={`text-right py-3 px-4 ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`}>₹{stockReport.reduce((s, r) => s + r.po_amount, 0).toFixed(2)}</td>
                    <td className={`text-right py-3 px-4 ${isDarkMode ? 'text-green-400' : 'text-green-600'}`}>{stockReport.reduce((s, r) => s + r.co_qty, 0).toFixed(2)}</td>
                    <td className={`text-right py-3 px-4 ${isDarkMode ? 'text-green-400' : 'text-green-600'}`}>₹{stockReport.reduce((s, r) => s + r.co_amount, 0).toFixed(2)}</td>
                    <td className="text-right py-3 px-4">{stockReport.reduce((s, r) => s + r.total_qty, 0).toFixed(2)}</td>
                    <td className="text-right py-3 px-4">₹{stockReport.reduce((s, r) => s + r.total_amount, 0).toFixed(2)}</td>
                    <td className={`text-right py-3 px-4 ${isDarkMode ? 'text-red-400' : 'text-red-600'}`}>{stockReport.reduce((s, r) => s + r.gr_qty, 0).toFixed(2)}</td>
                    <td className={`text-right py-3 px-4 ${isDarkMode ? 'text-purple-400' : 'text-purple-600'}`}>{stockReport.reduce((s, r) => s + r.net_qty, 0).toFixed(2)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* Monthly Report Tab */}
      {activeTab === 'monthly' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
            <div className="flex-1" />
            <h2 className={`text-xl font-semibold text-center ${textClass}`}>Monthly Report</h2>
            <div className="flex-1 flex justify-end">
              <button
                onClick={exportMonthlyToExcel}
                className="px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600 flex items-center gap-2"
                data-testid="monthly-export-excel"
              >
                <Download className="w-4 h-4" /> Export to Excel
              </button>
            </div>
          </div>
          
          {/* Date Filter */}
          <div className="flex gap-4 mb-6 justify-center">
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>From Date</label>
              <input
                type="date"
                value={dateFilter.from}
                onChange={(e) => setDateFilter(prev => ({ ...prev, from: e.target.value }))}
                className={`px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>To Date</label>
              <input
                type="date"
                value={dateFilter.to}
                onChange={(e) => setDateFilter(prev => ({ ...prev, to: e.target.value }))}
                className={`px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
          </div>

          {/* Two Column Layout - Matching Original */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            {/* Left Side - Expenses & Closing */}
            <div className={`p-5 rounded-xl border ${cardClass}`}>
              <h3 className={`text-xl font-semibold mb-4 text-center ${isDarkMode ? 'text-purple-400' : 'text-purple-600'}`}>
                Outflow
                <div className={`h-1 w-24 mx-auto mt-1 ${isDarkMode ? 'bg-purple-500' : 'bg-purple-400'} rounded`}></div>
              </h3>
              
              <div className="space-y-3">
                {/* To Purchase */}
                <div className="flex items-center justify-between">
                  <label className={`font-medium ${labelClass}`}>To Purchase:</label>
                  <span className={`text-lg font-semibold ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`}>
                    ₹{getMonthlyData().totalPurchase.toFixed(2)}
                  </span>
                </div>
                <p className={`text-xs ${labelClass} text-right`}>
                  (PO: ₹{getMonthlyData().purchases.toFixed(2)} + CO: ₹{getMonthlyData().coPurchases.toFixed(2)})
                </p>
                
                {/* Expenses List - Grouped by Type */}
                <div className={`mt-4 pt-4 border-t ${isDarkMode ? 'border-slate-600' : 'border-gray-300'}`}>
                  <h4 className={`font-medium mb-2 ${textClass}`}>Expenses (Totals by Type):</h4>
                  <div className="max-h-48 overflow-y-auto space-y-1">
                    {Object.keys(getMonthlyData().expensesByType).length === 0 ? (
                      <p className={`text-sm ${labelClass}`}>No expenses in this period</p>
                    ) : (
                      Object.entries(getMonthlyData().expensesByType).map(([type, data], idx) => (
                        <div key={idx} className={`flex items-center justify-between p-2 rounded text-sm ${isDarkMode ? 'bg-slate-700/30' : 'bg-gray-100'}`}>
                          <div className="flex items-center gap-2">
                            <span className={`text-xs px-1.5 py-0.5 rounded ${
                              data.category === 'Personal' ? 'bg-orange-500/20 text-orange-500' : 
                              data.category === 'Running' ? 'bg-pink-500/20 text-pink-500' : 
                              'bg-red-500/20 text-red-500'
                            }`}>
                              {data.category === 'Personal' ? 'P' : data.category === 'Running' ? 'R' : 'S'}
                            </span>
                            <span className={textClass}>{type}</span>
                          </div>
                          <span className="text-red-500 font-medium">₹{data.amount.toFixed(2)}</span>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-dashed">
                    <label className={`font-medium ${labelClass}`}>Total Expenses:</label>
                    <span className={`text-lg font-semibold text-red-500`}>₹{getMonthlyData().expenses.toFixed(2)}</span>
                  </div>
                </div>
                
                {/* Closing Balance */}
                <div className={`mt-4 pt-4 border-t ${isDarkMode ? 'border-slate-600' : 'border-gray-300'}`}>
                  <div className="flex items-center justify-between">
                    <label className={`font-medium ${labelClass}`}>Closing Balance:</label>
                    <span className={`text-lg font-semibold ${textClass}`}>₹{getMonthlyData().closingBalance.toFixed(2)}</span>
                  </div>
                  <p className={`text-xs ${labelClass} text-right`}>(Last day of selected period)</p>
                </div>
                
                {/* Final Total */}
                <div className={`mt-4 p-3 rounded-lg ${isDarkMode ? 'bg-red-500/20' : 'bg-red-100'}`}>
                  <div className="flex items-center justify-between">
                    <label className={`font-bold ${isDarkMode ? 'text-red-400' : 'text-red-700'}`}>Final Total:</label>
                    <span className={`text-xl font-bold ${isDarkMode ? 'text-red-400' : 'text-red-700'}`}>
                      ₹{getMonthlyData().finalTotal.toFixed(2)}
                    </span>
                  </div>
                  <p className={`text-xs ${labelClass} text-right`}>(Expenses + Closing Balance)</p>
                </div>
              </div>
            </div>

            {/* Right Side - Opening & Sales */}
            <div className={`p-5 rounded-xl border ${cardClass}`}>
              <h3 className={`text-xl font-semibold mb-4 text-center ${isDarkMode ? 'text-purple-400' : 'text-purple-600'}`}>
                Inflow
                <div className={`h-1 w-24 mx-auto mt-1 ${isDarkMode ? 'bg-purple-500' : 'bg-purple-400'} rounded`}></div>
              </h3>
              
              <div className="space-y-4">
                {/* Opening Balance */}
                <div className="flex items-center justify-between">
                  <label className={`font-medium ${labelClass}`}>Opening Balance:</label>
                  <span className={`text-lg font-semibold ${textClass}`}>₹{getMonthlyData().openingBalance.toFixed(2)}</span>
                </div>
                <p className={`text-xs ${labelClass} text-right`}>(First day of selected period)</p>
                
                {/* Sales */}
                <div className={`mt-4 pt-4 border-t ${isDarkMode ? 'border-slate-600' : 'border-gray-300'}`}>
                  <div className="flex items-center justify-between">
                    <label className={`font-medium ${labelClass}`}>Total Sales:</label>
                    <span className={`text-lg font-semibold ${isDarkMode ? 'text-green-400' : 'text-green-600'}`}>
                      ₹{getMonthlyData().sales.toFixed(2)}
                    </span>
                  </div>
                </div>
                
                {/* Total Inflow */}
                <div className={`mt-4 p-3 rounded-lg ${isDarkMode ? 'bg-green-500/20' : 'bg-green-100'}`}>
                  <div className="flex items-center justify-between">
                    <label className={`font-bold ${isDarkMode ? 'text-green-400' : 'text-green-700'}`}>Total Inflow:</label>
                    <span className={`text-xl font-bold ${isDarkMode ? 'text-green-400' : 'text-green-700'}`}>
                      ₹{(getMonthlyData().openingBalance + getMonthlyData().sales).toFixed(2)}
                    </span>
                  </div>
                  <p className={`text-xs ${labelClass} text-right`}>(Opening Balance + Sales)</p>
                </div>
                
                {/* Summary Stats */}
                <div className={`mt-6 pt-4 border-t ${isDarkMode ? 'border-slate-600' : 'border-gray-300'}`}>
                  <h4 className={`font-medium mb-3 ${textClass}`}>Summary:</h4>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className={labelClass}>Days in Period:</span>
                      <span className={`font-medium ${textClass}`}>{getMonthlyData().days}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className={labelClass}>Shop Expenses:</span>
                      <span className={`font-medium text-red-500`}>₹{getMonthlyData().shopExpenses.toFixed(2)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className={labelClass}>Personal Expenses:</span>
                      <span className={`font-medium text-orange-500`}>₹{getMonthlyData().personalExpenses.toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Difference Bar */}
          {(() => {
            const monthlyDiff = (getMonthlyData().openingBalance + getMonthlyData().sales) - getMonthlyData().finalTotal;
            return (
              <div className={`p-4 rounded-xl text-center ${monthlyDiff >= 0 ? 'bg-green-100' : 'bg-red-100'}`}>
                <span className={`text-xl font-bold ${monthlyDiff >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                  Difference: ₹{monthlyDiff.toFixed(2)}
                </span>
                <p className={`text-sm ${monthlyDiff >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  (Total Inflow - Final Total)
                </p>
              </div>
            );
          })()}

          {/* Personal Expenses Breakdown - Reference Only (Outside boxes) */}
          {Object.keys(getMonthlyData().personalExpensesByType).length > 0 && (
            <div className={`mt-6 p-5 rounded-xl border ${isDarkMode ? 'bg-orange-500/5 border-orange-500/30' : 'bg-orange-50 border-orange-200'}`}>
              <h3 className={`text-lg font-semibold mb-3 text-orange-500`}>
                Personal Expenses Breakdown (For Reference Only)
              </h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {Object.entries(getMonthlyData().personalExpensesByType).map(([type, amount], idx) => (
                  <div key={idx} className={`p-3 rounded-lg ${isDarkMode ? 'bg-orange-500/10' : 'bg-orange-100'}`}>
                    <p className={`text-sm ${labelClass}`}>{type}</p>
                    <p className="text-lg font-bold text-orange-500">₹{amount.toFixed(2)}</p>
                  </div>
                ))}
              </div>
              <div className={`mt-3 pt-3 border-t ${isDarkMode ? 'border-orange-500/30' : 'border-orange-200'} flex justify-end`}>
                <span className={`text-lg font-bold text-orange-500`}>
                  Total Personal: ₹{getMonthlyData().personalExpenses.toFixed(2)}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Expenses Tab */}
      {activeTab === 'expenses' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <h2 className={`text-xl font-semibold mb-4 ${textClass}`}>Expense Summary (Totals by Type)</h2>
          
          {/* Date Filter for Expenses */}
          <div className="flex gap-4 mb-4">
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>From Date</label>
              <input
                type="date"
                value={dateFilter.from}
                onChange={(e) => setDateFilter(prev => ({ ...prev, from: e.target.value }))}
                className={`px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>To Date</label>
              <input
                type="date"
                value={dateFilter.to}
                onChange={(e) => setDateFilter(prev => ({ ...prev, to: e.target.value }))}
                className={`px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <button
              onClick={() => setDateFilter({ from: '', to: '' })}
              className={`self-end px-4 py-2 rounded-lg ${isDarkMode ? 'bg-slate-700 hover:bg-slate-600 text-white' : 'bg-gray-200 hover:bg-gray-300 text-gray-700'}`}
            >
              Clear Filter
            </button>
          </div>
          
          {/* Summary */}
          <div className="grid grid-cols-4 gap-4 mb-6">
            <div className={`p-3 rounded-lg ${isDarkMode ? 'bg-red-500/20' : 'bg-red-100'}`}>
              <p className={`text-sm ${labelClass}`}>Total Expenses</p>
              <p className={`text-xl font-bold text-red-500`}>₹{getMonthlyData().expenses.toFixed(2)}</p>
            </div>
            <div className={`p-3 rounded-lg ${isDarkMode ? 'bg-pink-500/20' : 'bg-pink-100'}`}>
              <p className={`text-sm ${labelClass}`}>Running Expenses</p>
              <p className={`text-xl font-bold ${isDarkMode ? 'text-pink-400' : 'text-pink-600'}`}>₹{getMonthlyData().runningExpenses.toFixed(2)}</p>
            </div>
            <div className={`p-3 rounded-lg ${isDarkMode ? 'bg-red-500/10' : 'bg-red-50'}`}>
              <p className={`text-sm ${labelClass}`}>Shop Expenses</p>
              <p className={`text-xl font-bold text-red-500`}>₹{getMonthlyData().shopExpenses.toFixed(2)}</p>
            </div>
            <div className={`p-3 rounded-lg ${isDarkMode ? 'bg-orange-500/10' : 'bg-orange-50'}`}>
              <p className={`text-sm ${labelClass}`}>Personal Expenses</p>
              <p className={`text-xl font-bold text-orange-500`}>₹{getMonthlyData().personalExpenses.toFixed(2)}</p>
            </div>
          </div>
          
          {/* Expense Totals by Type Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className={`border-b ${isDarkMode ? 'text-slate-400 border-slate-700' : 'text-gray-600 border-gray-300'}`}>
                  <th className="text-left py-2 px-3">Expense Type</th>
                  <th className="text-left py-2 px-3">Category</th>
                  <th className="text-right py-2 px-3">Total Amount</th>
                </tr>
              </thead>
              <tbody>
                {Object.keys(getMonthlyData().expensesByType).length === 0 ? (
                  <tr>
                    <td colSpan="3" className={`text-center py-8 ${labelClass}`}>
                      No expenses found for the selected period
                    </td>
                  </tr>
                ) : (
                  Object.entries(getMonthlyData().expensesByType)
                    .sort((a, b) => b[1].amount - a[1].amount) // Sort by amount descending
                    .map(([type, data], idx) => (
                    <tr key={idx} className={`border-b ${isDarkMode ? 'text-white border-slate-700/50' : 'text-gray-900 border-gray-200'}`}>
                      <td className="py-3 px-3 font-medium">{type}</td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          data.category === 'Personal' ? 'bg-orange-500/20 text-orange-500' : 
                          data.category === 'Running' ? 'bg-pink-500/20 text-pink-500' : 
                          'bg-red-500/20 text-red-500'
                        }`}>
                          {data.category || 'Shop'}
                        </span>
                      </td>
                      <td className="text-right py-3 px-3 text-red-500 font-bold text-lg">₹{data.amount.toFixed(2)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {Object.keys(getMonthlyData().expensesByType).length > 0 && (
                <tfoot>
                  <tr className={`font-bold ${isDarkMode ? 'text-white bg-slate-700/50' : 'text-gray-900 bg-gray-100'}`}>
                    <td className="py-3 px-3">GRAND TOTAL</td>
                    <td className="py-3 px-3"></td>
                    <td className="text-right py-3 px-3 text-red-500 text-xl">₹{getMonthlyData().expenses.toFixed(2)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {/* Category-wise Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
            {/* Running Expenses Breakdown */}
            {Object.keys(getMonthlyData().runningExpensesByType).length > 0 && (
              <div className={`p-4 rounded-xl border ${isDarkMode ? 'bg-pink-500/5 border-pink-500/30' : 'bg-pink-50 border-pink-200'}`}>
                <h4 className={`font-medium mb-3 ${isDarkMode ? 'text-pink-400' : 'text-pink-600'}`}>Running Expenses</h4>
                <div className="space-y-2">
                  {Object.entries(getMonthlyData().runningExpensesByType).map(([type, amount], idx) => (
                    <div key={idx} className="flex justify-between">
                      <span className={labelClass}>{type}</span>
                      <span className={`font-medium ${isDarkMode ? 'text-pink-400' : 'text-pink-600'}`}>₹{amount.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Shop Expenses Breakdown */}
            {Object.keys(getMonthlyData().shopExpensesByType).length > 0 && (
              <div className={`p-4 rounded-xl border ${isDarkMode ? 'bg-red-500/5 border-red-500/30' : 'bg-red-50 border-red-200'}`}>
                <h4 className={`font-medium mb-3 text-red-500`}>Shop Expenses</h4>
                <div className="space-y-2">
                  {Object.entries(getMonthlyData().shopExpensesByType).map(([type, amount], idx) => (
                    <div key={idx} className="flex justify-between">
                      <span className={labelClass}>{type}</span>
                      <span className="font-medium text-red-500">₹{amount.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Personal Expenses Breakdown */}
            {Object.keys(getMonthlyData().personalExpensesByType).length > 0 && (
              <div className={`p-4 rounded-xl border ${isDarkMode ? 'bg-orange-500/5 border-orange-500/30' : 'bg-orange-50 border-orange-200'}`}>
                <h4 className={`font-medium mb-3 text-orange-500`}>Personal Expenses</h4>
                <div className="space-y-2">
                  {Object.entries(getMonthlyData().personalExpensesByType).map(([type, amount], idx) => (
                    <div key={idx} className="flex justify-between">
                      <span className={labelClass}>{type}</span>
                      <span className="font-medium text-orange-500">₹{amount.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Creditors Tab */}
      {activeTab === 'creditors' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <h2 className={`text-xl font-semibold mb-4 ${textClass}`}>Creditors Master</h2>
          
          <div className="flex gap-2 mb-4">
            <input
              type="text"
              value={newCreditor.name}
              onChange={(e) => setNewCreditor(prev => ({ ...prev, name: e.target.value }))}
              placeholder="Name"
              className={`flex-1 px-3 py-2 border rounded-lg ${inputClass}`}
            />
            <input
              type="text"
              value={newCreditor.phone}
              onChange={(e) => setNewCreditor(prev => ({ ...prev, phone: e.target.value }))}
              placeholder="Phone"
              className={`w-40 px-3 py-2 border rounded-lg ${inputClass}`}
            />
            <input
              type="number"
              value={newCreditor.amount || ''}
              onChange={(e) => setNewCreditor(prev => ({ ...prev, amount: parseFloat(e.target.value) || 0 }))}
              placeholder="Amount"
              className={`w-32 px-3 py-2 border rounded-lg ${inputClass}`}
            />
            <button onClick={addCreditor} className="px-4 py-2 bg-purple-500 text-white rounded-lg hover:bg-purple-600">
              <Plus className="w-5 h-5" />
            </button>
          </div>

          <div className="space-y-2">
            {creditors.map(c => (
              <div key={c.id} className={`flex items-center justify-between p-4 rounded-lg ${isDarkMode ? 'bg-slate-700/50' : 'bg-gray-100'}`}>
                <div>
                  <p className={`font-medium ${textClass}`}>{c.name}</p>
                  <p className={`text-sm ${labelClass}`}>{c.phone}</p>
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-xl font-bold text-yellow-500">₹{c.amount}</span>
                  <button onClick={async () => { await axios.delete(`${API}/creditors/${c.id}`); loadData(); }} className="p-2 text-red-400 hover:bg-red-500/20 rounded">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className={`mt-6 p-4 rounded-lg ${isDarkMode ? 'bg-yellow-500/20' : 'bg-yellow-100'}`}>
            <p className={labelClass}>Total Creditors Amount</p>
            <p className={`text-3xl font-bold ${isDarkMode ? 'text-yellow-400' : 'text-yellow-700'}`}>₹{totalCreditorsAmount.toFixed(2)}</p>
          </div>
        </div>
      )}

      {/* Performance Tab - Only Running Expenses */}
      {activeTab === 'performance' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
            <h2 className={`text-xl font-semibold ${textClass}`}>Performance Analysis</h2>
          </div>

          {/* From/To Date Filter */}
          <div className="flex flex-wrap gap-4 mb-4">
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>From Date</label>
              <input
                type="date"
                value={dateFilter.from}
                onChange={(e) => setDateFilter(prev => ({ ...prev, from: e.target.value }))}
                className={`px-3 py-2 border rounded-lg ${inputClass}`}
                data-testid="daily-perf-date-from"
              />
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>To Date</label>
              <input
                type="date"
                value={dateFilter.to}
                onChange={(e) => setDateFilter(prev => ({ ...prev, to: e.target.value }))}
                className={`px-3 py-2 border rounded-lg ${inputClass}`}
                data-testid="daily-perf-date-to"
              />
            </div>
            {(dateFilter.from || dateFilter.to) && (
              <div className="flex items-end">
                <button
                  onClick={() => setDateFilter({ from: '', to: '' })}
                  className={`px-3 py-2 rounded-lg text-sm ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {/* Note */}
          <div className={`mb-4 p-3 rounded-lg ${isDarkMode ? 'bg-pink-500/10 border border-pink-500/30' : 'bg-pink-50 border border-pink-200'}`}>
            <p className={`text-sm ${isDarkMode ? 'text-pink-400' : 'text-pink-700'}`}>
              <strong>Note:</strong> Performance calculations use only <strong>Running Expenses</strong>. Shop and Personal expenses are excluded from profit calculations.
            </p>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3 mb-6">
            {(() => {
              const perf = getPerformanceData();
              const fmt = (n) => '₹' + (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
              return (
                <>
                  <div className={`p-3 rounded-lg ${isDarkMode ? 'bg-green-500/20' : 'bg-green-100'}`}>
                    <p className={`text-xs ${labelClass}`}>Total Sales</p>
                    <p className={`text-lg font-bold tracking-tight break-words ${isDarkMode ? 'text-green-400' : 'text-green-700'}`}>{fmt(perf.sales)}</p>
                  </div>
                  <div className={`p-3 rounded-lg ${isDarkMode ? 'bg-blue-500/20' : 'bg-blue-100'}`}>
                    <p className={`text-xs ${labelClass}`}>Total Purchases</p>
                    <p className={`text-lg font-bold tracking-tight break-words ${isDarkMode ? 'text-blue-400' : 'text-blue-700'}`}>{fmt(perf.totalPurchases)}</p>
                  </div>
                  <div className={`p-3 rounded-lg ${isDarkMode ? 'bg-cyan-500/20' : 'bg-cyan-100'}`}>
                    <p className={`text-xs ${labelClass}`}>Total Payments</p>
                    <p className={`text-lg font-bold tracking-tight break-words ${isDarkMode ? 'text-cyan-300' : 'text-cyan-700'}`}>{fmt(perf.totalPayments)}</p>
                    <p className={`text-[10px] mt-1 ${labelClass} break-words`}>PO {fmt(perf.poPaid)} + CO {fmt(perf.coPaid)}</p>
                  </div>
                  <div className={`p-3 rounded-lg ${isDarkMode ? 'bg-pink-500/20' : 'bg-pink-100'}`}>
                    <p className={`text-xs ${labelClass}`}>Running Expenses</p>
                    <p className={`text-lg font-bold tracking-tight break-words ${isDarkMode ? 'text-pink-400' : 'text-pink-700'}`}>{fmt(perf.runningExpenses)}</p>
                  </div>
                  <div className={`p-3 rounded-lg ${isDarkMode ? 'bg-red-500/20' : 'bg-red-100'}`}>
                    <p className={`text-xs ${labelClass}`}>Shop (Excluded)</p>
                    <p className={`text-lg font-bold tracking-tight break-words ${isDarkMode ? 'text-red-400' : 'text-red-700'}`}>{fmt(perf.shopExpenses)}</p>
                  </div>
                  <div className={`p-3 rounded-lg ${isDarkMode ? 'bg-orange-500/20' : 'bg-orange-100'}`}>
                    <p className={`text-xs ${labelClass}`}>Personal (Excluded)</p>
                    <p className={`text-lg font-bold tracking-tight break-words ${isDarkMode ? 'text-orange-400' : 'text-orange-700'}`}>{fmt(perf.personalExpenses)}</p>
                  </div>
                  <div className={`p-3 rounded-lg ${perf.netProfit >= 0 ? (isDarkMode ? 'bg-green-500/20' : 'bg-green-100') : (isDarkMode ? 'bg-red-500/20' : 'bg-red-100')}`}>
                    <p className={`text-xs ${labelClass}`}>Net Profit/Loss</p>
                    <p className={`text-lg font-bold tracking-tight break-words ${perf.netProfit >= 0 ? (isDarkMode ? 'text-green-400' : 'text-green-700') : (isDarkMode ? 'text-red-400' : 'text-red-700')}`}>{fmt(perf.netProfit)}</p>
                  </div>
                </>
              );
            })()}
          </div>

          {(() => {
            const perf = getPerformanceData();
            return (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className={`p-4 rounded-lg ${isDarkMode ? 'bg-slate-700/50' : 'bg-gray-100'}`}>
                  <p className={`text-xs ${labelClass}`}>Gross Margin</p>
                  <p className={`text-2xl font-bold tracking-tight break-words ${perf.grossMargin >= 0 ? 'text-green-500' : 'text-red-500'}`}>{perf.grossMargin.toFixed(1)}%</p>
                  <p className={`text-[10px] mt-1 ${labelClass}`}>(Sales − Total Payments) ÷ Sales</p>
                </div>
                <div className={`p-4 rounded-lg ${isDarkMode ? 'bg-slate-700/50' : 'bg-gray-100'}`}>
                  <p className={`text-xs ${labelClass}`}>Net Profit Margin</p>
                  <p className={`text-2xl font-bold tracking-tight break-words ${perf.netProfitMargin >= 0 ? 'text-green-500' : 'text-red-500'}`}>{perf.netProfitMargin.toFixed(1)}%</p>
                  <p className={`text-[10px] mt-1 ${labelClass}`}>(Gross Profit − Running Exp) ÷ Sales</p>
                </div>
                <div className={`p-4 rounded-lg ${isDarkMode ? 'bg-slate-700/50' : 'bg-gray-100'}`}>
                  <p className={`text-xs ${labelClass}`}>Expense Ratio</p>
                  <p className={`text-2xl font-bold tracking-tight break-words ${textClass}`}>{perf.expenseRatio.toFixed(1)}%</p>
                  <p className={`text-[10px] mt-1 ${labelClass}`}>Running Expenses ÷ Sales</p>
                </div>
                <div className={`p-4 rounded-lg ${isDarkMode ? 'bg-slate-700/50' : 'bg-gray-100'}`}>
                  <p className={`text-xs ${labelClass}`}>Purchase Ratio</p>
                  <p className={`text-2xl font-bold tracking-tight break-words ${textClass}`}>{perf.purchaseRatio.toFixed(1)}%</p>
                  <p className={`text-[10px] mt-1 ${labelClass}`}>Total Payments ÷ Sales</p>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Expense Master Tab - Personal, Shop, and Running */}
      {activeTab === 'master' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <h2 className={`text-xl font-semibold mb-4 ${textClass}`}>Expense Categories</h2>
          
          <div className={`mb-4 p-3 rounded-lg ${isDarkMode ? 'bg-pink-500/10 border border-pink-500/30' : 'bg-pink-50 border border-pink-200'}`}>
            <p className={`text-sm ${isDarkMode ? 'text-pink-400' : 'text-pink-700'}`}>
              <strong>Running</strong> expenses are used for performance/profit calculations. 
              <strong> Shop</strong> and <strong>Personal</strong> expenses are excluded from profit calculations.
            </p>
          </div>
          
          <div className="flex gap-2 mb-4">
            <input
              type="text"
              value={newCategory.name}
              onChange={(e) => setNewCategory(prev => ({ ...prev, name: e.target.value }))}
              placeholder="Category Name"
              className={`flex-1 px-3 py-2 border rounded-lg ${inputClass}`}
            />
            <select
              value={newCategory.group}
              onChange={(e) => setNewCategory(prev => ({ ...prev, group: e.target.value }))}
              className={`w-40 px-3 py-2 border rounded-lg ${inputClass}`}
            >
              <option value="Running">Running</option>
              <option value="Shop">Shop</option>
              <option value="Personal">Personal</option>
            </select>
            <button onClick={addCategory} className="px-4 py-2 bg-purple-500 text-white rounded-lg hover:bg-purple-600">
              <Plus className="w-5 h-5" />
            </button>
          </div>

          {/* Running Expenses */}
          <div className="mb-6">
            <h3 className={`text-lg font-medium mb-2 ${isDarkMode ? 'text-pink-400' : 'text-pink-600'}`}>Running Expenses (Used for Performance Analysis)</h3>
            <div className="space-y-2">
              {expenseCategories.filter(c => c.group === 'Running').map(c => (
                <div key={c.id} className={`flex items-center justify-between p-3 rounded-lg ${isDarkMode ? 'bg-pink-500/10' : 'bg-pink-50'}`}>
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded text-xs font-medium bg-pink-500/20 text-pink-500`}>R</span>
                    <span className={textClass}>{c.name}</span>
                  </div>
                  <button onClick={async () => { await axios.delete(`${API}/expense-categories/${c.id}`); loadData(); }} className="p-1 text-red-400 hover:bg-red-500/20 rounded">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              {expenseCategories.filter(c => c.group === 'Running').length === 0 && (
                <p className={`text-sm ${labelClass}`}>No running expense categories yet. Add one above.</p>
              )}
            </div>
          </div>

          {/* Shop Expenses */}
          <div className="mb-6">
            <h3 className={`text-lg font-medium mb-2 ${isDarkMode ? 'text-red-400' : 'text-red-600'}`}>Shop Expenses (Excluded from Performance)</h3>
            <div className="space-y-2">
              {expenseCategories.filter(c => c.group === 'Shop' || !c.group).map(c => (
                <div key={c.id} className={`flex items-center justify-between p-3 rounded-lg ${isDarkMode ? 'bg-red-500/10' : 'bg-red-50'}`}>
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded text-xs font-medium bg-red-500/20 text-red-500`}>S</span>
                    <span className={textClass}>{c.name}</span>
                  </div>
                  <button onClick={async () => { await axios.delete(`${API}/expense-categories/${c.id}`); loadData(); }} className="p-1 text-red-400 hover:bg-red-500/20 rounded">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Personal Expenses */}
          <div>
            <h3 className={`text-lg font-medium mb-2 ${isDarkMode ? 'text-orange-400' : 'text-orange-600'}`}>Personal Expenses (Excluded from Performance)</h3>
            <div className="space-y-2">
              {expenseCategories.filter(c => c.group === 'Personal').map(c => (
                <div key={c.id} className={`flex items-center justify-between p-3 rounded-lg ${isDarkMode ? 'bg-orange-500/10' : 'bg-orange-50'}`}>
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded text-xs font-medium bg-orange-500/20 text-orange-500`}>P</span>
                    <span className={textClass}>{c.name}</span>
                  </div>
                  <button onClick={async () => { await axios.delete(`${API}/expense-categories/${c.id}`); loadData(); }} className="p-1 text-red-400 hover:bg-red-500/20 rounded">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </AppWrapper>
  );
};

export default DailyBusinessApp;
