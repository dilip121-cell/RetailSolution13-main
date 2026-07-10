import React, { useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Save } from 'lucide-react';
import { API } from '../../App';
import { inputBg, textSub, Field, Modal } from './shared';

const CustomerForm = ({ customer, onClose, onSaved, isDarkMode }) => {
  const [form, setForm] = useState({
    phone: customer.phone || '',
    name: customer.name || '',
    birthdate: customer.birthdate || '',
    size: customer.size || '',
    requirements: customer.requirements || '',
    notes: customer.notes || '',
    loyalty_points: customer.loyalty_points != null ? String(customer.loyalty_points) : '',
  });
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!form.phone.trim()) { toast.error('Phone required'); return; }
    setBusy(true);
    try {
      // Only include `loyalty_points` in the payload when the user actually
      // typed a value. On the "Add Customer" path the field is left empty
      // by default — if we send 0 the backend used to wipe any accumulated
      // balance for a phone that already had an auto-stub from prior bills.
      const trimmedLp = String(form.loyalty_points || '').trim();
      const payload = { ...form };
      delete payload.loyalty_points;
      if (trimmedLp !== '') payload.loyalty_points = parseFloat(trimmedLp) || 0;
      if (customer.id) {
        await axios.put(`${API}/customers/${customer.id}`, { ...customer, ...payload });
      } else {
        await axios.post(`${API}/customers`, payload);
      }
      toast.success('Saved');
      onSaved();
    } catch { toast.error('Save failed'); }
    setBusy(false);
  };

  return (
    <Modal onClose={onClose} isDarkMode={isDarkMode} title={customer.id ? 'Modify Customer' : 'Add Customer'}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Phone *" isDarkMode={isDarkMode}>
          <input
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            data-testid="customer-form-phone"
            className={`w-full px-3 py-2 rounded-lg border ${inputBg(isDarkMode)} focus:outline-none focus:ring-2 focus:ring-pink-500`}
          />
        </Field>
        <Field label="Name" isDarkMode={isDarkMode}>
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            data-testid="customer-form-name"
            className={`w-full px-3 py-2 rounded-lg border ${inputBg(isDarkMode)} focus:outline-none focus:ring-2 focus:ring-pink-500`}
          />
        </Field>
        <Field label="Birthdate (YYYY-MM-DD)" isDarkMode={isDarkMode}>
          <input
            type="date"
            value={form.birthdate}
            onChange={(e) => setForm({ ...form, birthdate: e.target.value })}
            className={`w-full px-3 py-2 rounded-lg border ${inputBg(isDarkMode)} focus:outline-none focus:ring-2 focus:ring-pink-500`}
          />
        </Field>
        <Field label="Size" isDarkMode={isDarkMode}>
          <input
            value={form.size}
            onChange={(e) => setForm({ ...form, size: e.target.value })}
            className={`w-full px-3 py-2 rounded-lg border ${inputBg(isDarkMode)} focus:outline-none focus:ring-2 focus:ring-pink-500`}
          />
        </Field>
        <Field label="Loyalty Points" isDarkMode={isDarkMode}>
          <input
            type="number"
            min="0"
            step="1"
            value={form.loyalty_points}
            onChange={(e) => setForm({ ...form, loyalty_points: e.target.value })}
            placeholder="0"
            data-testid="customer-form-loyalty-points"
            className={`w-full px-3 py-2 rounded-lg border ${inputBg(isDarkMode)} focus:outline-none focus:ring-2 focus:ring-pink-500`}
          />
          <div className={`text-[10px] mt-1 ${textSub(isDarkMode)}`}>
            Manual override — useful for crediting points to customers whose past bills were saved without a phone. Future bills with this phone will keep accruing on top of whatever you set here.
          </div>
        </Field>
        <div className="sm:col-span-2">
          <Field label="Requirements / Notes" isDarkMode={isDarkMode}>
            <textarea
              rows={3}
              value={form.requirements}
              onChange={(e) => setForm({ ...form, requirements: e.target.value })}
              className={`w-full px-3 py-2 rounded-lg border ${inputBg(isDarkMode)} focus:outline-none focus:ring-2 focus:ring-pink-500`}
            />
          </Field>
        </div>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <button onClick={onClose} className={`px-4 py-2 rounded-lg border ${isDarkMode ? 'border-slate-600 text-slate-300' : 'border-gray-300 text-gray-700'}`}>Cancel</button>
        <button onClick={save} disabled={busy} data-testid="customer-form-save" className="px-4 py-2 rounded-lg bg-gradient-to-r from-pink-500 to-rose-600 text-white font-semibold disabled:opacity-50">
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </Modal>
  );
};

export default CustomerForm;
