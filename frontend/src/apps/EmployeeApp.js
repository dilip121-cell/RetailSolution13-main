import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { 
  Plus, Save, Trash2, Edit2, Users, Calendar, Wallet, 
  FileText, DollarSign, ChevronLeft, ChevronRight, Download, Upload,
  Award, Printer
} from 'lucide-react';
import { toast } from 'sonner';
import { AppWrapper, API, confirmAction } from '../App';
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import { exportStyledExcel } from '../utils/exportUtils';
import { printSalarySlip, downloadSalarySlip } from '../utils/salarySlip';

const EmployeeApp = ({ onBack, isDarkMode, toggleTheme, initialAction }) => {
  const [activeTab, setActiveTab] = useState('employees');
  const [employees, setEmployees] = useState([]);
  const [advances, setAdvances] = useState([]);
  const [salaries, setSalaries] = useState([]);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [attendance, setAttendance] = useState({});
  
  const [newEmployee, setNewEmployee] = useState({ name: '', mobile: '', dob: '', basic: 0, commission_rate: 0 });
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [newAdvance, setNewAdvance] = useState({ day: 1, amount: 0 });
  
  const [salaryForm, setSalaryForm] = useState({
    basic: 0, commission: 0, monday: 0, bonus: 0,
    leave: 0, other: 0, monthly_advance: 0, carry_prev: 0,
    calculated: 0, paid: 0, carry_next: 0, note: ''
  });

  // Commissions state
  const _today = new Date();
  const _firstOfMonth = new Date(_today.getFullYear(), _today.getMonth(), 1);
  const _ymd = (d) => d.toISOString().slice(0, 10);
  const [commStart, setCommStart] = useState(_ymd(_firstOfMonth));
  const [commEnd, setCommEnd] = useState(_ymd(_today));
  const [commSalesperson, setCommSalesperson] = useState('');
  const [commDefaultRate, setCommDefaultRate] = useState(0);
  const [commApplyYear, setCommApplyYear] = useState(_today.getFullYear());
  const [commApplyMonth, setCommApplyMonth] = useState(_today.getMonth() + 1);
  const [commData, setCommData] = useState(null);
  const [commLoading, setCommLoading] = useState(false);
  const [commApplyMsg, setCommApplyMsg] = useState('');
  const [commApplyResult, setCommApplyResult] = useState(null); // { updated:[], skipped:[] }

  const loadCommissions = async () => {
    setCommLoading(true);
    try {
      const params = new URLSearchParams();
      if (commStart) params.append('start', commStart);
      if (commEnd) params.append('end', commEnd);
      if (commSalesperson) params.append('salesperson', commSalesperson);
      if (commDefaultRate) params.append('default_rate', String(commDefaultRate));
      const res = await axios.get(`${API}/commissions?${params.toString()}`);
      setCommData(res.data);
    } catch (e) {
      console.error('Commissions load failed', e);
      setCommData({ totals: { gross: 0, returned: 0, net: 0, bills: 0, commission: 0 }, by_salesperson: [], items: [] });
    } finally {
      setCommLoading(false);
    }
  };

  const applyCommissions = async () => {
    setCommLoading(true);
    setCommApplyMsg('');
    setCommApplyResult(null);
    try {
      const params = new URLSearchParams();
      if (commStart) params.append('start', commStart);
      if (commEnd) params.append('end', commEnd);
      if (commSalesperson) params.append('salesperson', commSalesperson);
      if (commDefaultRate) params.append('default_rate', String(commDefaultRate));
      const res = await axios.get(`${API}/commissions?${params.toString()}`);
      setCommData(res.data);

      // Salary period comes from the manual picker (defaults to today's month/year).
      const targetYear = parseInt(commApplyYear, 10);
      const targetMonth = parseInt(commApplyMonth, 10);

      // Write each matched salesperson's commission into their Salary record.
      const applyRes = await axios.post(`${API}/commissions/apply-to-salary`, {
        start: commStart,
        end: commEnd,
        salesperson: commSalesperson,
        default_rate: commDefaultRate,
        year: targetYear,
        month: targetMonth,
      });
      setCommApplyResult(applyRes.data || { updated: [], skipped: [] });
      const updatedCount = (applyRes.data?.updated || []).length;
      const skippedCount = (applyRes.data?.skipped || []).length;
      setCommApplyMsg(
        `Applied to ${months[targetMonth - 1]} ${targetYear} salary — ${updatedCount} employee(s) updated` +
        (skippedCount ? ` · ${skippedCount} salesperson(s) skipped` : '')
      );
      // Refresh local salary cache so the Salary tab reflects the new commission immediately.
      try {
        const sRes = await axios.get(`${API}/salaries`);
        setSalaries(sRes.data);
        if (selectedEmployee) {
          const cur = sRes.data.find((s) => s.emp_id === selectedEmployee.id && s.year === selectedYear && s.month === selectedMonth);
          if (cur) setSalaryForm(cur);
        }
      } catch (_) { /* ignore */ }
    } catch (e) {
      console.error('Commissions apply failed', e);
      setCommApplyMsg('Failed to apply commissions to salary.');
    } finally {
      setCommLoading(false);
    }
  };

  // Quick jump from Commissions → Salary tab for a specific employee + period.
  const openSalaryFor = (empId, year, month) => {
    const emp = employees.find((e) => e.id === empId);
    if (!emp) return;
    setSelectedEmployee(emp);
    setSelectedYear(year);
    setSelectedMonth(month);
    setActiveTab('salary');
  };

  useEffect(() => {
    if (activeTab === 'commissions') loadCommissions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // Theme classes
  const cardClass = isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-white border-gray-200 shadow-sm';
  const inputClass = isDarkMode ? 'bg-slate-700 border-slate-600 text-white' : 'bg-white border-gray-300 text-gray-900';
  const labelClass = isDarkMode ? 'text-slate-400' : 'text-gray-600';
  const textClass = isDarkMode ? 'text-white' : 'text-gray-900';
  const tabBgClass = isDarkMode ? 'bg-slate-800/50' : 'bg-gray-100';
  const tabInactiveClass = isDarkMode ? 'text-slate-400 hover:bg-slate-700' : 'text-gray-600 hover:bg-gray-200';
  const listItemClass = isDarkMode ? 'bg-slate-700/50' : 'bg-gray-100';

  const tabs = [
    { id: 'employees', name: 'Employees', icon: Users },
    { id: 'attendance', name: 'Attendance', icon: Calendar },
    { id: 'advance', name: 'Advance', icon: Wallet },
    { id: 'salary', name: 'Salary', icon: DollarSign },
    { id: 'commissions', name: 'Commissions', icon: Award },
    { id: 'reports', name: 'Reports', icon: FileText },
  ];

  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const attendanceStatuses = ['P', 'A', 'L', 'M'];
  const statusColors = {
    'P': 'bg-green-500',
    'A': 'bg-red-500',
    'L': 'bg-yellow-500',
    'M': 'bg-blue-500'
  };

  useEffect(() => {
    loadData();
  }, []);

  // Deep-link from Global Search (Ctrl+K) — pre-select the requested employee.
  useEffect(() => {
    if (!initialAction?.id || employees.length === 0) return;
    const emp = employees.find((e) => e.id === initialAction.id);
    if (emp) {
      setSelectedEmployee(emp);
      setActiveTab(initialAction.tab || 'employees');
    }
  }, [initialAction, employees]);

  useEffect(() => {
    if (selectedEmployee && activeTab === 'attendance') {
      loadAttendance();
    }
  }, [selectedEmployee, selectedYear, selectedMonth, activeTab]);

  useEffect(() => {
    if (selectedEmployee && activeTab === 'salary') {
      loadSalaryData();
    }
  }, [selectedEmployee, selectedYear, selectedMonth, activeTab]);

  const loadData = async () => {
    try {
      const [empRes, advRes, salRes] = await Promise.all([
        axios.get(`${API}/employees`),
        axios.get(`${API}/advances`),
        axios.get(`${API}/salaries`)
      ]);
      setEmployees(empRes.data);
      setAdvances(advRes.data);
      setSalaries(salRes.data);
    } catch (err) {
      console.error('Error loading data:', err);
    }
  };

  const loadAttendance = async () => {
    if (!selectedEmployee) return;
    try {
      const res = await axios.get(`${API}/attendance/${selectedEmployee.id}/${selectedYear}/${selectedMonth}`);
      setAttendance(res.data?.days || {});
    } catch (err) {
      setAttendance({});
    }
  };

  const loadSalaryData = async () => {
    if (!selectedEmployee) return;

    try {
      // 1) Fresh monthly advance total for this employee/period.
      const advRes = await axios.get(`${API}/advances/${selectedEmployee.id}/${selectedYear}/${selectedMonth}`);
      const monthlyAdvance = (advRes.data || []).reduce((sum, a) => sum + (a.amount || 0), 0);

      // 2) Fresh carry-forward from the previous month's saved salary.
      let prevMonth = selectedMonth - 1;
      let prevYear = selectedYear;
      if (prevMonth === 0) { prevMonth = 12; prevYear -= 1; }
      const prevSalRes = await axios.get(`${API}/salaries/${selectedEmployee.id}/${prevYear}/${prevMonth}`);
      const carryPrev = prevSalRes.data?.carry_next || 0;

      // 3) Current month's salary doc (if any).
      const salRes = await axios.get(`${API}/salaries/${selectedEmployee.id}/${selectedYear}/${selectedMonth}`);

      if (salRes.data) {
        // A salary was already saved for this month, but advances may have
        // been added/removed since. ALWAYS override monthly_advance and
        // carry_prev with the freshly computed values so newly-added
        // advances flow into the deduction side immediately; then
        // recompute `calculated` + `carry_next` on top of the merged form.
        const merged = {
          ...salRes.data,
          monthly_advance: monthlyAdvance,
          carry_prev: carryPrev,
        };
        const earnings = (merged.basic || 0) + (merged.commission || 0) + (merged.monday || 0) + (merged.bonus || 0);
        const deductions = (merged.leave || 0) + (merged.other || 0) + (merged.monthly_advance || 0) + (merged.carry_prev || 0);
        merged.calculated = earnings - deductions;
        merged.carry_next = merged.calculated - (merged.paid || 0);
        setSalaryForm(merged);
      } else {
        setSalaryForm({
          basic: selectedEmployee.basic,
          commission: 0,
          monday: 0,
          bonus: 0,
          leave: 0,
          other: 0,
          monthly_advance: monthlyAdvance,
          carry_prev: carryPrev,
          calculated: 0,
          paid: 0,
          carry_next: 0,
          note: ''
        });
      }
    } catch (err) {
      console.error('Error loading salary data:', err);
    }
  };

  const addEmployee = async () => {
    if (!newEmployee.name) return;
    try {
      await axios.post(`${API}/employees`, newEmployee);
      loadData();
      setNewEmployee({ name: '', mobile: '', dob: '', basic: 0, commission_rate: 0 });
    } catch (err) {
      toast.error('Error adding employee');
    }
  };

  const updateEmployee = async () => {
    if (!editingEmployee) return;
    try {
      await axios.put(`${API}/employees/${editingEmployee.id}`, editingEmployee);
      loadData();
      setEditingEmployee(null);
      toast.success('Employee updated');
    } catch (err) {
      toast.error('Error updating employee');
    }
  };

  const deleteEmployee = async (id) => {
    const ok = await confirmAction({ title: 'Delete this employee?', message: 'This will also make their advances / salary rows orphan.', danger: true, confirmText: 'Delete' });
    if (!ok) return;
    try {
      await axios.delete(`${API}/employees/${id}`);
      loadData();
      if (selectedEmployee?.id === id) setSelectedEmployee(null);
      toast.success('Employee deleted');
    } catch (err) {
      toast.error('Error deleting employee');
    }
  };

  const toggleAttendance = async (day) => {
    if (!selectedEmployee) return;
    
    const currentStatus = attendance[day] || '';
    const currentIndex = attendanceStatuses.indexOf(currentStatus);
    const nextIndex = (currentIndex + 1) % (attendanceStatuses.length + 1);
    const nextStatus = nextIndex === attendanceStatuses.length ? '' : attendanceStatuses[nextIndex];
    
    const newAttendance = { ...attendance };
    if (nextStatus) {
      newAttendance[day] = nextStatus;
    } else {
      delete newAttendance[day];
    }
    
    setAttendance(newAttendance);
    
    try {
      await axios.post(`${API}/attendance`, {
        emp_id: selectedEmployee.id,
        year: selectedYear,
        month: selectedMonth,
        days: newAttendance
      });
    } catch (err) {
      console.error('Error saving attendance:', err);
    }
  };

  const getDaysInMonth = () => {
    return new Date(selectedYear, selectedMonth, 0).getDate();
  };

  const getFirstDayOfMonth = () => {
    return new Date(selectedYear, selectedMonth - 1, 1).getDay();
  };

  const getAttendanceSummary = () => {
    const summary = { P: 0, A: 0, L: 0, M: 0 };
    Object.values(attendance).forEach(status => {
      if (summary.hasOwnProperty(status)) {
        summary[status]++;
      }
    });
    return summary;
  };

  const addAdvance = async () => {
    if (!selectedEmployee || !newAdvance.amount) return;
    try {
      await axios.post(`${API}/advances`, {
        emp_id: selectedEmployee.id,
        year: selectedYear,
        month: selectedMonth,
        day: newAdvance.day,
        amount: newAdvance.amount
      });
      loadData();
      loadSalaryData();
      setNewAdvance({ day: 1, amount: 0 });
      toast.success('Advance added');
    } catch (err) {
      toast.error('Error adding advance');
    }
  };

  const deleteAdvance = async (id) => {
    try {
      await axios.delete(`${API}/advances/${id}`);
      loadData();
      loadSalaryData();
      toast.success('Advance removed');
    } catch (err) {
      toast.error('Error deleting advance');
    }
  };

  const calculateSalary = () => {
    const earnings = salaryForm.basic + salaryForm.commission + salaryForm.monday + salaryForm.bonus;
    const deductions = salaryForm.leave + salaryForm.other + salaryForm.monthly_advance + salaryForm.carry_prev;
    const calculated = earnings - deductions;
    const carryNext = calculated - salaryForm.paid;
    
    setSalaryForm(prev => ({
      ...prev,
      calculated,
      carry_next: carryNext
    }));
  };

  const saveSalary = async () => {
    if (!selectedEmployee) return;
    try {
      await axios.post(`${API}/salaries`, {
        emp_id: selectedEmployee.id,
        year: selectedYear,
        month: selectedMonth,
        ...salaryForm
      });
      toast.success('Salary saved');
      printSalarySlip({
        employee: selectedEmployee,
        period: { year: selectedYear, month: selectedMonth },
        attendanceSummary: getAttendanceSummary(),
        advances: getEmployeeAdvances(),
        salary: salaryForm,
      });
      loadData();
    } catch (err) {
      toast.error('Error saving salary');
    }
  };

  const getEmployeeAdvances = () => {
    if (!selectedEmployee) return [];
    return advances.filter(a => 
      a.emp_id === selectedEmployee.id && 
      a.year === selectedYear && 
      a.month === selectedMonth
    );
  };

  const exportToExcel = async () => {
    const data = employees.map(emp => {
      const empAdvances = advances.filter(a => a.emp_id === emp.id);
      const empSalaries = salaries.filter(s => s.emp_id === emp.id);
      const lastSalary = empSalaries[empSalaries.length - 1];
      
      return {
        'Name': emp.name,
        'Mobile': emp.mobile,
        'DOB': emp.dob,
        'Basic Salary': emp.basic,
        'Total Advances': empAdvances.reduce((s, a) => s + a.amount, 0),
        'Last Salary Paid': lastSalary?.paid || 0,
        'Carry Forward': lastSalary?.carry_next || 0
      };
    });
    await exportStyledExcel(data, {
      title: 'EMPLOYEE REPORT',
      subtitle: `Generated on ${new Date().toLocaleDateString('en-IN')} | Total Employees: ${data.length}`,
      currencyColumns: ['Basic Salary', 'Total Advances', 'Last Salary Paid', 'Carry Forward'],
      sheetName: 'Employees',
      filename: 'employee_report.xlsx',
      showSummary: true,
      summaryColumns: ['Basic Salary', 'Total Advances', 'Last Salary Paid', 'Carry Forward']
    });
  };

  return (
    <AppWrapper appId="employee" onBack={onBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme}>
      {/* Tabs */}
      <div className={`flex flex-wrap gap-2 mb-6 p-2 rounded-xl ${tabBgClass}`}>
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-all ${activeTab === tab.id ? 'bg-orange-500 text-white' : tabInactiveClass}`}
          >
            <tab.icon className="w-4 h-4" />
            {tab.name}
          </button>
        ))}
      </div>

      {/* Employee Selection (for tabs that need it) */}
      {['attendance', 'advance', 'salary', 'reports'].includes(activeTab) && (
        <div className={`rounded-xl p-4 border mb-6 ${cardClass}`}>
          <div className="flex flex-wrap gap-4 items-center">
            <div className="flex-1 min-w-48">
              <label className={`block text-sm mb-1 ${labelClass}`}>Select Employee</label>
              <select
                value={selectedEmployee?.id || ''}
                onChange={(e) => setSelectedEmployee(employees.find(emp => emp.id === e.target.value))}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              >
                <option value="">Select Employee</option>
                {employees.map(emp => (
                  <option key={emp.id} value={emp.id}>{emp.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Year</label>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(parseInt(e.target.value))}
                className={`px-3 py-2 border rounded-lg ${inputClass}`}
              >
                {[2024, 2025, 2026].map(y => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Month</label>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(parseInt(e.target.value))}
                className={`px-3 py-2 border rounded-lg ${inputClass}`}
              >
                {months.map((m, i) => (
                  <option key={i} value={i + 1}>{m}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Employees Tab */}
      {activeTab === 'employees' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <h2 className={`text-xl font-semibold mb-4 ${textClass}`}>Employee Management</h2>
          
          {/* Add Employee Form */}
          <div className="grid grid-cols-1 md:grid-cols-6 gap-3 mb-6">
            <input
              type="text"
              value={newEmployee.name}
              onChange={(e) => setNewEmployee(prev => ({ ...prev, name: e.target.value }))}
              placeholder="Name"
              className={`px-3 py-2 border rounded-lg ${inputClass}`}
            />
            <input
              type="text"
              value={newEmployee.mobile}
              onChange={(e) => setNewEmployee(prev => ({ ...prev, mobile: e.target.value }))}
              placeholder="Mobile"
              className={`px-3 py-2 border rounded-lg ${inputClass}`}
            />
            <input
              type="date"
              value={newEmployee.dob}
              onChange={(e) => setNewEmployee(prev => ({ ...prev, dob: e.target.value }))}
              className={`px-3 py-2 border rounded-lg ${inputClass}`}
            />
            <input
              type="number"
              value={newEmployee.basic || ''}
              onChange={(e) => setNewEmployee(prev => ({ ...prev, basic: parseFloat(e.target.value) || 0 }))}
              placeholder="Basic Salary"
              className={`px-3 py-2 border rounded-lg ${inputClass}`}
            />
            <input
              type="number"
              step="0.01"
              value={newEmployee.commission_rate || ''}
              onChange={(e) => setNewEmployee(prev => ({ ...prev, commission_rate: parseFloat(e.target.value) || 0 }))}
              placeholder="Commission ₹/pc"
              data-testid="employee-commission-rate-input"
              className={`px-3 py-2 border rounded-lg ${inputClass}`}
            />
            <button onClick={addEmployee} className="px-4 py-2 bg-orange-500 text-white rounded-lg hover:bg-orange-600 flex items-center justify-center gap-2">
              <Plus className="w-5 h-5" /> Add
            </button>
          </div>

          {/* Employee List */}
          <div className="space-y-3">
            {employees.map(emp => (
              <div key={emp.id} className={`p-4 rounded-lg ${listItemClass}`}>
                {editingEmployee?.id === emp.id ? (
                  <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
                    <input
                      type="text"
                      value={editingEmployee.name}
                      onChange={(e) => setEditingEmployee(prev => ({ ...prev, name: e.target.value }))}
                      className={`px-3 py-2 border rounded-lg ${inputClass}`}
                    />
                    <input
                      type="text"
                      value={editingEmployee.mobile}
                      onChange={(e) => setEditingEmployee(prev => ({ ...prev, mobile: e.target.value }))}
                      className={`px-3 py-2 border rounded-lg ${inputClass}`}
                    />
                    <input
                      type="date"
                      value={editingEmployee.dob}
                      onChange={(e) => setEditingEmployee(prev => ({ ...prev, dob: e.target.value }))}
                      className={`px-3 py-2 border rounded-lg ${inputClass}`}
                    />
                    <input
                      type="number"
                      value={editingEmployee.basic}
                      onChange={(e) => setEditingEmployee(prev => ({ ...prev, basic: parseFloat(e.target.value) || 0 }))}
                      className={`px-3 py-2 border rounded-lg ${inputClass}`}
                    />
                    <input
                      type="number"
                      step="0.01"
                      value={editingEmployee.commission_rate || ''}
                      onChange={(e) => setEditingEmployee(prev => ({ ...prev, commission_rate: parseFloat(e.target.value) || 0 }))}
                      placeholder="Commission ₹/pc"
                      data-testid="employee-commission-rate-edit"
                      className={`px-3 py-2 border rounded-lg ${inputClass}`}
                    />
                    <div className="flex gap-2">
                      <button onClick={updateEmployee} className="flex-1 px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600">
                        <Save className="w-5 h-5 mx-auto" />
                      </button>
                      <button onClick={() => setEditingEmployee(null)} className={`flex-1 px-4 py-2 rounded-lg ${isDarkMode ? 'bg-slate-600 text-white hover:bg-slate-500' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className={`font-medium text-lg ${textClass}`}>{emp.name}</h3>
                      <p className={`text-sm ${labelClass}`}>
                        {emp.mobile} | DOB: {emp.dob} | Basic: ₹{emp.basic} | Comm: ₹{emp.commission_rate || 0}/pc
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => setEditingEmployee(emp)} className="p-2 text-blue-400 hover:bg-blue-500/20 rounded-lg">
                        <Edit2 className="w-5 h-5" />
                      </button>
                      <button onClick={() => deleteEmployee(emp.id)} className="p-2 text-red-400 hover:bg-red-500/20 rounded-lg">
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Attendance Tab */}
      {activeTab === 'attendance' && selectedEmployee && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <h2 className={`text-xl font-semibold mb-4 ${textClass}`}>
            Attendance - {selectedEmployee.name} - {months[selectedMonth - 1]} {selectedYear}
          </h2>
          
          {/* Legend */}
          <div className="flex gap-4 mb-4">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 bg-green-500 rounded"></div>
              <span className={`text-sm ${labelClass}`}>Present (P)</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 bg-red-500 rounded"></div>
              <span className={`text-sm ${labelClass}`}>Absent (A)</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 bg-yellow-500 rounded"></div>
              <span className={`text-sm ${labelClass}`}>Leave (L)</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 bg-blue-500 rounded"></div>
              <span className={`text-sm ${labelClass}`}>Monday Off (M)</span>
            </div>
          </div>

          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-2 mb-6">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
              <div key={day} className={`text-center font-medium py-2 ${labelClass}`}>{day}</div>
            ))}
            
            {/* Empty cells for days before first of month */}
            {Array.from({ length: getFirstDayOfMonth() }).map((_, i) => (
              <div key={`empty-${i}`} className="h-12"></div>
            ))}
            
            {/* Calendar days */}
            {Array.from({ length: getDaysInMonth() }).map((_, i) => {
              const day = String(i + 1);
              const status = attendance[day];
              return (
                <button
                  key={day}
                  onClick={() => toggleAttendance(day)}
                  className={`h-12 rounded-lg flex items-center justify-center text-white font-medium transition-all hover:scale-105 ${
                    status ? statusColors[status] : (isDarkMode ? 'bg-slate-700 hover:bg-slate-600' : 'bg-gray-200 hover:bg-gray-300 text-gray-700')
                  }`}
                >
                  {day}
                  {status && <span className="text-xs ml-1">({status})</span>}
                </button>
              );
            })}
          </div>

          {/* Summary */}
          <div className="grid grid-cols-4 gap-4">
            {Object.entries(getAttendanceSummary()).map(([status, count]) => (
              <div key={status} className={`${statusColors[status]}/20 p-4 rounded-lg text-center`}>
                <p className={`text-2xl font-bold ${textClass}`}>{count}</p>
                <p className={`text-sm ${labelClass}`}>
                  {status === 'P' ? 'Present' : status === 'A' ? 'Absent' : status === 'L' ? 'Leave' : 'Monday Off'}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Advance Tab */}
      {activeTab === 'advance' && selectedEmployee && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <h2 className={`text-xl font-semibold mb-4 ${textClass}`}>
            Advances - {selectedEmployee.name} - {months[selectedMonth - 1]} {selectedYear}
          </h2>
          
          {/* Add Advance */}
          <div className="flex gap-3 mb-6">
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Day</label>
              <select
                value={newAdvance.day}
                onChange={(e) => setNewAdvance(prev => ({ ...prev, day: parseInt(e.target.value) }))}
                className={`px-3 py-2 border rounded-lg ${inputClass}`}
              >
                {Array.from({ length: getDaysInMonth() }).map((_, i) => (
                  <option key={i + 1} value={i + 1}>{i + 1}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={`block text-sm mb-1 ${labelClass}`}>Amount (₹)</label>
              <input
                type="number"
                value={newAdvance.amount || ''}
                onChange={(e) => setNewAdvance(prev => ({ ...prev, amount: parseFloat(e.target.value) || 0 }))}
                className={`px-3 py-2 border rounded-lg w-32 ${inputClass}`}
              />
            </div>
            <div className="flex items-end">
              <button onClick={addAdvance} className="px-4 py-2 bg-orange-500 text-white rounded-lg hover:bg-orange-600 flex items-center gap-2">
                <Plus className="w-5 h-5" /> Add Advance
              </button>
            </div>
          </div>

          {/* Advances List */}
          <div className="space-y-2 mb-6">
            {getEmployeeAdvances().map(adv => (
              <div key={adv.id} className={`flex items-center justify-between p-4 rounded-lg ${listItemClass}`}>
                <div>
                  <span className={textClass}>Day {adv.day}</span>
                  <span className={`ml-2 ${labelClass}`}>({months[adv.month - 1]} {adv.year})</span>
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-xl font-bold text-orange-400">₹{adv.amount}</span>
                  <button onClick={() => deleteAdvance(adv.id)} className="p-2 text-red-400 hover:bg-red-500/20 rounded">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Total */}
          <div className="bg-orange-500/20 p-4 rounded-lg">
            <p className={`text-sm ${labelClass}`}>Total Advances This Month</p>
            <p className="text-3xl font-bold text-orange-400">
              ₹{getEmployeeAdvances().reduce((sum, a) => sum + a.amount, 0)}
            </p>
          </div>
        </div>
      )}

      {/* Salary Tab */}
      {activeTab === 'salary' && selectedEmployee && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <h2 className={`text-xl font-semibold mb-4 ${textClass}`}>
            Salary Calculation - {selectedEmployee.name} - {months[selectedMonth - 1]} {selectedYear}
          </h2>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            {/* Earnings */}
            <div>
              <h3 className="text-lg font-medium text-green-500 mb-3">Earnings</h3>
              <div className="space-y-3">
                <div>
                  <label className={`block text-sm mb-1 ${labelClass}`}>Basic Salary</label>
                  <input
                    type="number"
                    value={salaryForm.basic || ''}
                    onChange={(e) => setSalaryForm(prev => ({ ...prev, basic: parseFloat(e.target.value) || 0 }))}
                    className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
                  />
                </div>
                <div>
                  <label className={`block text-sm mb-1 ${labelClass}`}>Commission</label>
                  <input
                    type="number"
                    value={salaryForm.commission || ''}
                    onChange={(e) => setSalaryForm(prev => ({ ...prev, commission: parseFloat(e.target.value) || 0 }))}
                    className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
                  />
                </div>
                <div>
                  <label className={`block text-sm mb-1 ${labelClass}`}>Monday Pay</label>
                  <input
                    type="number"
                    value={salaryForm.monday || ''}
                    onChange={(e) => setSalaryForm(prev => ({ ...prev, monday: parseFloat(e.target.value) || 0 }))}
                    className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
                  />
                </div>
                <div>
                  <label className={`block text-sm mb-1 ${labelClass}`}>Bonus</label>
                  <input
                    type="number"
                    value={salaryForm.bonus || ''}
                    onChange={(e) => setSalaryForm(prev => ({ ...prev, bonus: parseFloat(e.target.value) || 0 }))}
                    className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
                  />
                </div>
              </div>
            </div>

            {/* Deductions */}
            <div>
              <h3 className="text-lg font-medium text-red-400 mb-3">Deductions</h3>
              <div className="space-y-3">
                <div>
                  <label className={`block text-sm mb-1 ${labelClass}`}>Leave Deduction</label>
                  <input
                    type="number"
                    value={salaryForm.leave || ''}
                    onChange={(e) => setSalaryForm(prev => ({ ...prev, leave: parseFloat(e.target.value) || 0 }))}
                    className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
                  />
                </div>
                <div>
                  <label className={`block text-sm mb-1 ${labelClass}`}>Other Deductions</label>
                  <input
                    type="number"
                    value={salaryForm.other || ''}
                    onChange={(e) => setSalaryForm(prev => ({ ...prev, other: parseFloat(e.target.value) || 0 }))}
                    className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
                  />
                </div>
                <div>
                  <label className={`block text-sm mb-1 ${labelClass}`}>Monthly Advance</label>
                  <input
                    type="number"
                    value={salaryForm.monthly_advance}
                    readOnly
                    className={`w-full px-3 py-2 border rounded-lg ${isDarkMode ? 'bg-slate-600 border-slate-600 text-slate-300' : 'bg-gray-100 border-gray-300 text-gray-600'}`}
                  />
                </div>
                <div>
                  <label className={`block text-sm mb-1 ${labelClass}`}>Carry Forward (Previous)</label>
                  <input
                    type="number"
                    value={salaryForm.carry_prev}
                    readOnly
                    className={`w-full px-3 py-2 border rounded-lg ${isDarkMode ? 'bg-slate-600 border-slate-600 text-slate-300' : 'bg-gray-100 border-gray-300 text-gray-600'}`}
                  />
                </div>
              </div>
            </div>
          </div>

          <button onClick={calculateSalary} className="px-6 py-3 bg-blue-500 text-white rounded-lg hover:bg-blue-600 mb-6">
            Calculate Salary
          </button>

          {/* Results */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <div className="bg-green-500/20 p-4 rounded-lg">
              <p className={`text-sm ${labelClass}`}>Calculated Salary</p>
              <p className="text-2xl font-bold text-green-500">₹{salaryForm.calculated.toFixed(2)}</p>
            </div>
            <div className={`p-4 rounded-lg ${listItemClass}`}>
              <label className={`block text-sm mb-1 ${labelClass}`}>Amount Paid</label>
              <input
                type="number"
                value={salaryForm.paid || ''}
                onChange={(e) => {
                  const paid = parseFloat(e.target.value) || 0;
                  setSalaryForm(prev => ({ ...prev, paid, carry_next: prev.calculated - paid }));
                }}
                className={`w-full px-3 py-2 border rounded-lg ${inputClass}`}
              />
            </div>
            <div className={`p-4 rounded-lg ${salaryForm.carry_next >= 0 ? 'bg-yellow-500/20' : 'bg-red-500/20'}`}>
              <p className={`text-sm ${labelClass}`}>Carry Forward</p>
              <p className={`text-2xl font-bold ${salaryForm.carry_next >= 0 ? 'text-yellow-500' : 'text-red-400'}`}>
                ₹{salaryForm.carry_next.toFixed(2)}
              </p>
            </div>
            <div className={`p-4 rounded-lg ${listItemClass}`}>
              <label className={`block text-sm mb-1 ${labelClass}`}>Note</label>
              <input
                type="text"
                value={salaryForm.note}
                onChange={(e) => setSalaryForm(prev => ({ ...prev, note: e.target.value }))}
                className={`w-full px-2 py-1 border rounded text-sm ${inputClass}`}
              />
            </div>
          </div>

          <button onClick={saveSalary} className="px-6 py-3 bg-orange-500 text-white rounded-lg hover:bg-orange-600 flex items-center gap-2">
            <Save className="w-5 h-5" /> Save Salary
          </button>
        </div>
      )}

      {/* Commissions Tab */}
      {activeTab === 'commissions' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <div className="flex items-center justify-between mb-4">
            <h2 className={`text-xl font-semibold ${textClass} flex items-center gap-2`}>
              <Award className="w-5 h-5" /> Salesperson Commissions
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 lg:grid-cols-7 gap-3 mb-4">
            <div>
              <label className={`text-xs ${labelClass}`}>Start Date</label>
              <input
                type="date"
                value={commStart}
                onChange={(e) => setCommStart(e.target.value)}
                data-testid="comm-start-date"
                className={`w-full mt-1 px-3 py-2 rounded-lg border ${inputClass}`}
              />
            </div>
            <div>
              <label className={`text-xs ${labelClass}`}>End Date</label>
              <input
                type="date"
                value={commEnd}
                onChange={(e) => setCommEnd(e.target.value)}
                data-testid="comm-end-date"
                className={`w-full mt-1 px-3 py-2 rounded-lg border ${inputClass}`}
              />
            </div>
            <div>
              <label className={`text-xs ${labelClass}`}>Salesperson (optional)</label>
              <select
                value={commSalesperson}
                onChange={(e) => setCommSalesperson(e.target.value)}
                data-testid="comm-salesperson-filter"
                className={`w-full mt-1 px-3 py-2 rounded-lg border ${inputClass}`}
              >
                <option value="">All</option>
                <option value="ABC">ABC (default)</option>
                {employees.map((e) => {
                  const val = e.employee_id || e.code || e.name;
                  return (
                    <option key={e.id || val} value={val}>
                      {(e.employee_id || e.code) ? `${e.employee_id || e.code} — ${e.name || ''}` : (e.name || '')}
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label className={`text-xs ${labelClass}`}>Default Rate ₹/pc</label>
              <input
                type="number"
                step="0.01"
                value={commDefaultRate || ''}
                onChange={(e) => setCommDefaultRate(parseFloat(e.target.value) || 0)}
                placeholder="used when employee rate is 0"
                data-testid="comm-default-rate"
                className={`w-full mt-1 px-3 py-2 rounded-lg border ${inputClass}`}
              />
            </div>
            <div>
              <label className={`text-xs ${labelClass}`}>Apply to Month</label>
              <select
                value={commApplyMonth}
                onChange={(e) => setCommApplyMonth(parseInt(e.target.value, 10))}
                data-testid="comm-apply-month"
                className={`w-full mt-1 px-3 py-2 rounded-lg border ${inputClass}`}
              >
                {months.map((m, i) => (
                  <option key={m} value={i + 1}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={`text-xs ${labelClass}`}>Year</label>
              <input
                type="number"
                value={commApplyYear}
                onChange={(e) => setCommApplyYear(parseInt(e.target.value, 10) || _today.getFullYear())}
                data-testid="comm-apply-year"
                className={`w-full mt-1 px-3 py-2 rounded-lg border ${inputClass}`}
              />
            </div>
            <div className="flex items-end">
              <button
                onClick={applyCommissions}
                disabled={commLoading}
                data-testid="comm-apply-btn"
                className="w-full px-4 py-2 bg-orange-500 text-white rounded-lg hover:bg-orange-600 disabled:opacity-50"
              >
                {commLoading ? 'Loading…' : 'Apply'}
              </button>
            </div>
          </div>

          <p className={`text-xs mb-3 ${labelClass}`}>
            <span className="font-semibold">Apply</span> writes each matched salesperson&apos;s commission into the <span className="font-semibold">Salary</span> tab for the month above.
            Salespersons that don&apos;t match an Employee (by Name) are shown under &ldquo;Skipped&rdquo;.
          </p>

          {commApplyMsg && (
            <div
              data-testid="comm-apply-msg"
              className={`mb-4 px-4 py-2 rounded-lg border text-sm ${isDarkMode ? 'bg-emerald-900/30 border-emerald-700 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}
            >
              {commApplyMsg}
            </div>
          )}

          {commApplyResult && (commApplyResult.skipped || []).length > 0 && (
            <div
              data-testid="comm-skipped-msg"
              className={`mb-4 px-4 py-2 rounded-lg border text-sm ${isDarkMode ? 'bg-amber-900/30 border-amber-700 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-800'}`}
            >
              Skipped: {(commApplyResult.skipped || []).map((s) => `${s.salesperson_number} (${s.reason})`).join(', ')}
            </div>
          )}

          {commData && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
                <div className={`p-4 rounded-lg ${listItemClass}`} data-testid="comm-total-gross">
                  <p className={`text-xs ${labelClass}`}>Pieces Sold (Gross)</p>
                  <p className="text-2xl font-bold text-emerald-500">{commData.totals?.gross || 0}</p>
                </div>
                <div className={`p-4 rounded-lg ${listItemClass}`} data-testid="comm-total-returned">
                  <p className={`text-xs ${labelClass}`}>Returned</p>
                  <p className="text-2xl font-bold text-rose-500">{commData.totals?.returned || 0}</p>
                </div>
                <div className={`p-4 rounded-lg ${listItemClass}`} data-testid="comm-total-net">
                  <p className={`text-xs ${labelClass}`}>Net Pieces</p>
                  <p className="text-2xl font-bold text-orange-500">{commData.totals?.net || 0}</p>
                </div>
                <div className={`p-4 rounded-lg ${listItemClass}`}>
                  <p className={`text-xs ${labelClass}`}>Bills</p>
                  <p className={`text-2xl font-bold ${textClass}`}>{commData.totals?.bills || 0}</p>
                </div>
                <div className={`p-4 rounded-lg ${listItemClass}`} data-testid="comm-total-commission">
                  <p className={`text-xs ${labelClass}`}>Total Commission</p>
                  <p className="text-2xl font-bold text-amber-500">₹{Number(commData.totals?.commission || 0).toFixed(2)}</p>
                </div>
              </div>

              <h3 className={`text-md font-semibold mb-2 ${textClass}`}>Per Salesperson</h3>
              <div className="overflow-x-auto rounded-lg mb-6">
                <table className="w-full text-sm">
                  <thead>
                    <tr className={isDarkMode ? 'bg-slate-700/50 text-slate-300' : 'bg-gray-100 text-gray-700'}>
                      <th className="px-3 py-2 text-left">Salesperson</th>
                      <th className="px-3 py-2 text-right">Gross</th>
                      <th className="px-3 py-2 text-right">Returned</th>
                      <th className="px-3 py-2 text-right">Net</th>
                      <th className="px-3 py-2 text-right">Amount (Net)</th>
                      <th className="px-3 py-2 text-right">Rate ₹/pc</th>
                      <th className="px-3 py-2 text-right">Commission</th>
                      <th className="px-3 py-2 text-center">Applied to Salary</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(commData.by_salesperson || []).length === 0 ? (
                      <tr><td colSpan={8} className={`text-center py-6 ${labelClass}`}>No sales in this range</td></tr>
                    ) : (commData.by_salesperson || []).map((row) => {
                      const applied = (commApplyResult?.updated || []).find(
                        (u) => String(u.salesperson_number).toLowerCase() === String(row.salesperson_number).toLowerCase()
                      );
                      const skipped = (commApplyResult?.skipped || []).find(
                        (s) => String(s.salesperson_number).toLowerCase() === String(row.salesperson_number).toLowerCase()
                      );
                      return (
                        <tr key={row.salesperson_number} className={`border-t ${isDarkMode ? 'border-slate-700' : 'border-gray-200'} ${textClass}`} data-testid={`comm-row-${row.salesperson_number}`}>
                          <td className="px-3 py-2 font-medium">{row.salesperson_number}</td>
                          <td className="px-3 py-2 text-right">{row.gross}</td>
                          <td className="px-3 py-2 text-right text-rose-500">{row.returned}</td>
                          <td className="px-3 py-2 text-right text-emerald-500 font-semibold">{row.net}</td>
                          <td className="px-3 py-2 text-right">₹{Number(row.amount || 0).toFixed(2)}</td>
                          <td className="px-3 py-2 text-right">₹{Number(row.commission_rate || 0).toFixed(2)}</td>
                          <td className="px-3 py-2 text-right font-semibold text-amber-500">₹{Number(row.commission || 0).toFixed(2)}</td>
                          <td className="px-3 py-2 text-center">
                            {applied ? (
                              <button
                                onClick={() => openSalaryFor(applied.emp_id, applied.year, applied.month)}
                                data-testid={`comm-view-salary-${row.salesperson_number}`}
                                className="px-2 py-1 rounded-md text-xs bg-emerald-500/20 text-emerald-500 hover:bg-emerald-500/30"
                              >
                                ✓ {months[applied.month - 1]} {applied.year} — View
                              </button>
                            ) : skipped ? (
                              <span className="text-xs text-amber-500">— {skipped.reason}</span>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <h3 className={`text-md font-semibold mb-2 ${textClass}`}>Item-level Detail</h3>
              <div className="overflow-x-auto rounded-lg max-h-96 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0">
                    <tr className={isDarkMode ? 'bg-slate-700/50 text-slate-300' : 'bg-gray-100 text-gray-700'}>
                      <th className="px-3 py-2 text-left">Date</th>
                      <th className="px-3 py-2 text-left">Bill #</th>
                      <th className="px-3 py-2 text-left">Salesperson</th>
                      <th className="px-3 py-2 text-left">Item</th>
                      <th className="px-3 py-2 text-left">Brand</th>
                      <th className="px-3 py-2 text-left">Size</th>
                      <th className="px-3 py-2 text-right">Price</th>
                      <th className="px-3 py-2 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(commData.items || []).length === 0 ? (
                      <tr><td colSpan={8} className={`text-center py-6 ${labelClass}`}>No items</td></tr>
                    ) : (commData.items || []).map((it, idx) => (
                      <tr key={idx} className={`border-t ${isDarkMode ? 'border-slate-700' : 'border-gray-200'} ${textClass}`}>
                        <td className="px-3 py-2">{it.date}</td>
                        <td className="px-3 py-2 font-mono">{it.bill_no}</td>
                        <td className="px-3 py-2">{it.salesperson_number}</td>
                        <td className="px-3 py-2">{it.item}</td>
                        <td className="px-3 py-2">{it.brand}</td>
                        <td className="px-3 py-2">{it.size}</td>
                        <td className="px-3 py-2 text-right">₹{Number(it.sell_price || 0).toFixed(2)}</td>
                        <td className="px-3 py-2 text-center">
                          {it.returned
                            ? <span className="text-rose-500">Returned</span>
                            : <span className="text-emerald-500">Sold</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Reports Tab */}
      {activeTab === 'reports' && (
        <div className={`rounded-xl p-6 border ${cardClass}`}>
          <div className="flex items-center justify-between mb-6">
            <h2 className={`text-xl font-semibold ${textClass}`}>Reports</h2>
            <div className="flex gap-2 flex-wrap">
              {selectedEmployee && (
                <>
                  <button
                    onClick={() => printSalarySlip({
                      employee: selectedEmployee,
                      period: { year: selectedYear, month: selectedMonth },
                      attendanceSummary: getAttendanceSummary(),
                      advances: getEmployeeAdvances(),
                      salary: salaryForm,
                    })}
                    data-testid="emp-report-print-btn"
                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2"
                  >
                    <Printer className="w-4 h-4" /> Print Salary Slip
                  </button>
                  <button
                    onClick={() => downloadSalarySlip({
                      employee: selectedEmployee,
                      period: { year: selectedYear, month: selectedMonth },
                      attendanceSummary: getAttendanceSummary(),
                      advances: getEmployeeAdvances(),
                      salary: salaryForm,
                    })}
                    data-testid="emp-report-export-slip-btn"
                    className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 flex items-center gap-2"
                  >
                    <Download className="w-4 h-4" /> Export Slip
                  </button>
                </>
              )}
              <button onClick={exportToExcel} className="px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600 flex items-center gap-2">
                <Download className="w-4 h-4" /> Export Excel
              </button>
            </div>
          </div>

          {selectedEmployee ? (
            <div>
              <h3 className={`text-lg font-medium mb-4 ${textClass}`}>
                {selectedEmployee.name} - {months[selectedMonth - 1]} {selectedYear}
              </h3>

              {/* Attendance Summary */}
              <div className="mb-6">
                <h4 className={`text-sm mb-2 ${labelClass}`}>Attendance Summary</h4>
                <div className="grid grid-cols-4 gap-4">
                  {Object.entries(getAttendanceSummary()).map(([status, count]) => (
                    <div key={status} className={`${statusColors[status]}/20 p-3 rounded-lg text-center`}>
                      <p className={`text-xl font-bold ${textClass}`}>{count}</p>
                      <p className={`text-xs ${labelClass}`}>
                        {status === 'P' ? 'Present' : status === 'A' ? 'Absent' : status === 'L' ? 'Leave' : 'Monday'}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Advances */}
              <div className="mb-6">
                <h4 className={`text-sm mb-2 ${labelClass}`}>Advances</h4>
                <div className="bg-orange-500/20 p-4 rounded-lg">
                  <p className="text-2xl font-bold text-orange-400">
                    ₹{getEmployeeAdvances().reduce((sum, a) => sum + a.amount, 0)}
                  </p>
                  <p className={`text-sm ${labelClass}`}>{getEmployeeAdvances().length} advance(s)</p>
                </div>
              </div>

              {/* Last Salary */}
              <div>
                <h4 className={`text-sm mb-2 ${labelClass}`}>Last Salary Info</h4>
                <div className="grid grid-cols-3 gap-4">
                  <div className="bg-green-500/20 p-4 rounded-lg">
                    <p className={`text-sm ${labelClass}`}>Calculated</p>
                    <p className="text-xl font-bold text-green-500">₹{salaryForm.calculated.toFixed(2)}</p>
                  </div>
                  <div className="bg-blue-500/20 p-4 rounded-lg">
                    <p className={`text-sm ${labelClass}`}>Paid</p>
                    <p className="text-xl font-bold text-blue-400">₹{salaryForm.paid.toFixed(2)}</p>
                  </div>
                  <div className="bg-yellow-500/20 p-4 rounded-lg">
                    <p className={`text-sm ${labelClass}`}>Carry Forward</p>
                    <p className="text-xl font-bold text-yellow-500">₹{salaryForm.carry_next.toFixed(2)}</p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className={`text-center py-12 ${labelClass}`}>
              <Users className="w-16 h-16 mx-auto mb-4 opacity-50" />
              <p>Select an employee to view reports</p>
            </div>
          )}
        </div>
      )}

      {/* No employee selected message */}
      {['attendance', 'advance', 'salary'].includes(activeTab) && !selectedEmployee && (
        <div className={`rounded-xl p-12 border text-center ${cardClass}`}>
          <Users className={`w-16 h-16 mx-auto mb-4 ${isDarkMode ? 'text-slate-600' : 'text-gray-400'}`} />
          <p className={labelClass}>Please select an employee to continue</p>
        </div>
      )}
    </AppWrapper>
  );
};

export default EmployeeApp;
