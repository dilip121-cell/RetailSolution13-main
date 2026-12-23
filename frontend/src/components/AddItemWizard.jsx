import React, { useState, useMemo, useEffect } from 'react';
import { X, ChevronLeft, ChevronRight, Check, Plus, Tag } from 'lucide-react';
import { getSettings } from '../utils/settings';

// Resolve the default GST rate (Input GST from Settings → System) so the
// wizard's CGST/SGST/IGST fields auto-fill with the configured value when
// the shopkeeper opens it for a new line. Splits the rate evenly into
// CGST + SGST (intra-state) by default; IGST stays 0 unless the user
// chooses inter-state, in which case they can edit manually.
const _defaultGstSplit = () => {
  try {
    const r = Number(getSettings()?.tax?.inputGstRate);
    if (!Number.isFinite(r) || r <= 0) return { cgst: 0, sgst: 0, igst: 0 };
    return { cgst: r / 2, sgst: r / 2, igst: 0 };
  } catch {
    return { cgst: 0, sgst: 0, igst: 0 };
  }
};

/**
 * AddItemWizard - 4-step modal for adding a detailed item
 *
 * Step 1: Item Name (dropdown), Fit, Brand Name, Colour
 * Step 2: Quantity, Purchase Price, Purchase Discount, CGST, SGST, IGST, Selling Price
 * Step 3: Size toggle (Alpha S/L/XL/2XL/3XL/4XL/5XL  vs  Numeric 26-46) + qty per size
 * Step 4: Selling Discount (₹)
 *
 * Props:
 *  open: boolean
 *  onClose: () => void
 *  onSave: (refItem) => void
 *  itemOptions: [{id, name}]
 *  isDarkMode: boolean
 *  initial: existing refItem to edit (optional)
 */

const ALPHA_SIZES = ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL'];
const NUMERIC_SIZES = ['26', '28', '30', '32', '34', '36', '38', '40', '42', '44', '46'];

const StepIndicator = ({ step, total, isDarkMode }) => (
  <div className="flex items-center justify-center gap-2 mb-6">
    {Array.from({ length: total }).map((_, i) => {
      const n = i + 1;
      const active = step === n;
      const done = step > n;
      return (
        <div key={n} className="flex items-center">
          <div
            className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold transition-all
              ${active ? 'bg-blue-500 text-white scale-110 shadow-lg shadow-blue-500/30' :
                done ? 'bg-green-500 text-white' :
                isDarkMode ? 'bg-slate-700 text-slate-400' : 'bg-gray-200 text-gray-500'}`}
          >
            {done ? <Check className="w-4 h-4" /> : n}
          </div>
          {n !== total && (
            <div className={`w-10 h-0.5 mx-1 ${done ? 'bg-green-500' : isDarkMode ? 'bg-slate-700' : 'bg-gray-200'}`} />
          )}
        </div>
      );
    })}
  </div>
);

const AddItemWizard = ({ open, onClose, onSave, itemOptions = [], brandOptions = [], fitOptions = [], colourOptions = [], isDarkMode = true, initial = null, purchaseDiscountUnit = '%', showGstFields = true }) => {
  const [step, setStep] = useState(1);
  const [data, setData] = useState(() => {
    const g = _defaultGstSplit();
    return {
      item: '', fit: '', brand: '', colour: '',
      qty: 0, purchase_price: 0, purchase_discount: 0,
      cgst: g.cgst, sgst: g.sgst, igst: g.igst, selling_price: 0,
      size_type: 'alpha', sizes: {}, selling_discount: 0,
    };
  });

  useEffect(() => {
    if (open) {
      setStep(1);
      if (initial) {
        setData({
          item: initial.item || '',
          fit: initial.fit || '',
          brand: initial.brand || '',
          colour: initial.colour || '',
          qty: initial.qty || 0,
          purchase_price: initial.purchase_price || 0,
          purchase_discount: initial.purchase_discount || 0,
          cgst: initial.cgst || 0,
          sgst: initial.sgst || 0,
          igst: initial.igst || 0,
          selling_price: initial.selling_price || 0,
          size_type: initial.size_type || 'alpha',
          sizes: initial.sizes || {},
          selling_discount: initial.selling_discount || 0,
        });
      } else {
        const g = _defaultGstSplit();
        setData({
          item: '', fit: '', brand: '', colour: '',
          qty: 0, purchase_price: 0, purchase_discount: 0,
          cgst: g.cgst, sgst: g.sgst, igst: g.igst, selling_price: 0,
          size_type: 'alpha', sizes: {}, selling_discount: 0
        });
      }
    }
  }, [open, initial]);

  const sizesTotal = useMemo(
    () => Object.values(data.sizes || {}).reduce((s, v) => s + (parseInt(v) || 0), 0),
    [data.sizes]
  );

  // Keep qty auto-synced with sum of size quantities. This makes the
  // Quantity field on the pricing step behave as a computed, read-only
  // roll-up from the sizes captured on the previous step.
  useEffect(() => {
    setData(p => (p.qty === sizesTotal ? p : { ...p, qty: sizesTotal }));
  }, [sizesTotal]);

  if (!open) return null;

  const inputCls = isDarkMode
    ? 'w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:ring-2 focus:ring-blue-500 outline-none'
    : 'w-full px-3 py-2 bg-white border border-gray-300 rounded-lg text-gray-900 placeholder-gray-400 focus:ring-2 focus:ring-blue-500 outline-none';
  const labelCls = isDarkMode ? 'text-slate-300' : 'text-gray-700';
  const cardCls = isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-white border-gray-200';
  const textCls = isDarkMode ? 'text-white' : 'text-gray-900';
  const subtleCls = isDarkMode ? 'text-slate-400' : 'text-gray-600';

  const canNext = () => {
    if (step === 1) return !!data.item;
    if (step === 2) return sizesTotal > 0;
    if (step === 3) return parseInt(data.qty) > 0;
    return true;
  };

  const handleNext = () => {
    if (!canNext()) {
      if (step === 1) alert('Please select an Item Name');
      else if (step === 2) alert('Please enter at least one size quantity');
      else if (step === 3) alert('Total quantity must be greater than 0 (add sizes on the previous step)');
      return;
    }
    if (step < 4) setStep(step + 1);
  };

  const handleSubmit = () => {
    onSave({
      ...data,
      qty: parseInt(data.qty) || 0,
      purchase_price: parseFloat(data.purchase_price) || 0,
      purchase_discount: parseFloat(data.purchase_discount) || 0,
      cgst: parseFloat(data.cgst) || 0,
      sgst: parseFloat(data.sgst) || 0,
      igst: parseFloat(data.igst) || 0,
      selling_price: parseFloat(data.selling_price) || 0,
      selling_discount: parseFloat(data.selling_discount) || 0,
    });
    onClose();
  };

  const currentSizes = data.size_type === 'alpha' ? ALPHA_SIZES : NUMERIC_SIZES;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" data-testid="add-item-wizard">
      <div className={`wizard-big relative w-[94vw] max-w-6xl h-[92vh] flex flex-col rounded-2xl border ${cardCls} shadow-2xl`}>
        {/* Header */}
        <div className={`flex items-center justify-between p-5 border-b ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
              <Tag className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className={`text-lg font-bold ${textCls}`}>Add Item — Step {step} of 4</h2>
              <p className={`text-xs ${subtleCls}`}>
                {step === 1 && 'Item details'}
                {step === 2 && 'Sizes & quantity'}
                {step === 3 && 'Pricing & taxes'}
                {step === 4 && 'Selling discount'}
              </p>
            </div>
          </div>
          <button onClick={onClose} className={`p-2 rounded-lg ${isDarkMode ? 'hover:bg-slate-700' : 'hover:bg-gray-100'}`} data-testid="wizard-close">
            <X className={`w-5 h-5 ${textCls}`} />
          </button>
        </div>

        <div className="p-8 flex-1 min-h-0 overflow-auto">
          <StepIndicator step={step} total={4} isDarkMode={isDarkMode} />

          {/* Step 1 */}
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <label className={`block text-sm mb-1 ${labelCls}`}>Item Name *</label>
                <select
                  value={data.item}
                  onChange={(e) => setData(p => ({ ...p, item: e.target.value }))}
                  className={inputCls}
                  data-testid="wizard-item-name"
                >
                  <option value="">Select Item</option>
                  {itemOptions.map(i => <option key={i.id} value={i.name}>{i.name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className={`block text-sm mb-1 ${labelCls}`}>Fit</label>
                  <input
                    type="text" list="wizard-fit-list"
                    value={data.fit}
                    onChange={(e) => setData(p => ({ ...p, fit: e.target.value }))}
                    placeholder="e.g. Slim / Regular"
                    className={inputCls} data-testid="wizard-fit"
                    autoComplete="off"
                  />
                  <datalist id="wizard-fit-list">
                    {fitOptions.map(v => <option key={v} value={v} />)}
                  </datalist>
                </div>
                <div>
                  <label className={`block text-sm mb-1 ${labelCls}`}>Brand Name</label>
                  <input
                    type="text" list="wizard-brand-list"
                    value={data.brand}
                    onChange={(e) => setData(p => ({ ...p, brand: e.target.value }))}
                    placeholder="e.g. Levi's"
                    className={inputCls} data-testid="wizard-brand"
                    autoComplete="off"
                  />
                  <datalist id="wizard-brand-list">
                    {brandOptions.map(v => <option key={v} value={v} />)}
                  </datalist>
                </div>
                <div>
                  <label className={`block text-sm mb-1 ${labelCls}`}>Colour</label>
                  <input
                    type="text" list="wizard-colour-list"
                    value={data.colour}
                    onChange={(e) => setData(p => ({ ...p, colour: e.target.value }))}
                    placeholder="e.g. Blue"
                    className={inputCls} data-testid="wizard-colour"
                    autoComplete="off"
                  />
                  <datalist id="wizard-colour-list">
                    {colourOptions.map(v => <option key={v} value={v} />)}
                  </datalist>
                </div>
              </div>
            </div>
          )}

          {/* Step 2 — Sizes & quantity (moved from step 3) */}
          {step === 2 && (
            <div className="space-y-4">
              <div className={`flex items-center gap-2 p-1 rounded-lg w-fit ${isDarkMode ? 'bg-slate-800' : 'bg-gray-100'}`}>
                <button
                  type="button"
                  onClick={() => setData(p => ({ ...p, size_type: 'alpha', sizes: {} }))}
                  className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${data.size_type === 'alpha' ? 'bg-blue-500 text-white shadow' : (isDarkMode ? 'text-slate-300' : 'text-gray-600')}`}
                  data-testid="size-toggle-alpha"
                >
                  Alpha (S / L / XL …)
                </button>
                <button
                  type="button"
                  onClick={() => setData(p => ({ ...p, size_type: 'numeric', sizes: {} }))}
                  className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${data.size_type === 'numeric' ? 'bg-blue-500 text-white shadow' : (isDarkMode ? 'text-slate-300' : 'text-gray-600')}`}
                  data-testid="size-toggle-numeric"
                >
                  Numeric (26 … 46)
                </button>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3">
                {currentSizes.map(sz => (
                  <div key={sz}>
                    <label className={`block text-xs mb-1 ${labelCls}`}>{sz}</label>
                    <input
                      type="number" min="0"
                      value={data.sizes[sz] || ''}
                      onChange={(e) => setData(p => ({ ...p, sizes: { ...p.sizes, [sz]: parseInt(e.target.value) || 0 } }))}
                      className={inputCls}
                      data-testid={`wizard-size-${sz}`}
                    />
                  </div>
                ))}
              </div>

              <div className={`flex items-center justify-between p-3 rounded-lg border ${sizesTotal > 0 ? (isDarkMode ? 'bg-green-500/10 border-green-500/30' : 'bg-green-50 border-green-300') : (isDarkMode ? 'bg-amber-500/10 border-amber-500/30' : 'bg-amber-50 border-amber-300')}`}>
                <span className={textCls}>Total Quantity (auto)</span>
                <span className={`font-bold ${sizesTotal > 0 ? 'text-green-500' : 'text-amber-500'}`} data-testid="wizard-sizes-total">
                  {sizesTotal}
                </span>
              </div>
            </div>
          )}

          {/* Step 3 — Pricing & taxes (moved from step 2). Quantity is read-only, auto-summed from sizes. */}
          {step === 3 && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <label className={`block text-sm mb-1 ${labelCls}`}>Quantity (auto)</label>
                <input
                  type="number"
                  value={sizesTotal}
                  readOnly
                  className={`${inputCls} ${isDarkMode ? 'bg-slate-800 cursor-not-allowed opacity-80' : 'bg-gray-100 cursor-not-allowed'}`}
                  data-testid="wizard-qty"
                />
              </div>
              <div>
                <label className={`block text-sm mb-1 ${labelCls}`}>Purchase Price (₹)</label>
                <input type="number" step="0.01" value={data.purchase_price} onChange={(e) => setData(p => ({ ...p, purchase_price: e.target.value }))} className={inputCls} data-testid="wizard-purchase-price" />
              </div>
              <div>
                <label className={`block text-sm mb-1 ${labelCls}`}>Purchase Discount ({purchaseDiscountUnit})</label>
                <input type="number" step="0.01" value={data.purchase_discount} onChange={(e) => setData(p => ({ ...p, purchase_discount: e.target.value }))} className={inputCls} data-testid="wizard-purchase-discount" />
              </div>
              {showGstFields && (
                <>
                  <div>
                    <label className={`block text-sm mb-1 ${labelCls}`}>CGST (%)</label>
                    <input type="number" step="0.01" value={data.cgst} onChange={(e) => setData(p => ({ ...p, cgst: e.target.value }))} className={inputCls} data-testid="wizard-cgst" />
                  </div>
                  <div>
                    <label className={`block text-sm mb-1 ${labelCls}`}>SGST (%)</label>
                    <input type="number" step="0.01" value={data.sgst} onChange={(e) => setData(p => ({ ...p, sgst: e.target.value }))} className={inputCls} data-testid="wizard-sgst" />
                  </div>
                  <div>
                    <label className={`block text-sm mb-1 ${labelCls}`}>IGST (%)</label>
                    <input type="number" step="0.01" value={data.igst} onChange={(e) => setData(p => ({ ...p, igst: e.target.value }))} className={inputCls} data-testid="wizard-igst" />
                  </div>
                </>
              )}
              <div className={showGstFields ? 'col-span-2' : ''}>
                <label className={`block text-sm mb-1 ${labelCls}`}>Selling Price (₹ / unit)</label>
                <input type="number" step="0.01" value={data.selling_price} onChange={(e) => setData(p => ({ ...p, selling_price: e.target.value }))} className={inputCls} data-testid="wizard-selling-price" />
              </div>
            </div>
          )}

          {/* Step 4 */}
          {step === 4 && (
            <div className="space-y-4">
              <div>
                <label className={`block text-sm mb-1 ${labelCls}`}>Selling Discount (₹ off selling price)</label>
                <input type="number" step="0.01" value={data.selling_discount} onChange={(e) => setData(p => ({ ...p, selling_discount: e.target.value }))} className={inputCls} data-testid="wizard-selling-discount" />
                <p className={`text-xs mt-1 ${subtleCls}`}>
                  When the barcode is scanned to sell, ₹{parseFloat(data.selling_discount) || 0} will be discounted from the
                  selling price (₹{parseFloat(data.selling_price) || 0}).
                </p>
              </div>

              <div className={`p-4 rounded-lg ${isDarkMode ? 'bg-slate-800' : 'bg-gray-50'}`}>
                <p className={`text-sm font-semibold mb-2 ${textCls}`}>Summary</p>
                <div className={`text-sm grid grid-cols-2 gap-y-1 ${subtleCls}`}>
                  <span>Item:</span><span className={textCls}>{data.item || '—'}</span>
                  <span>Brand / Fit / Colour:</span><span className={textCls}>{[data.brand, data.fit, data.colour].filter(Boolean).join(' / ') || '—'}</span>
                  <span>Quantity:</span><span className={textCls}>{data.qty}</span>
                  <span>Purchase Price:</span><span className={textCls}>₹{data.purchase_price}</span>
                  <span>Selling Price:</span><span className={textCls}>₹{data.selling_price}</span>
                  <span>Selling After Discount:</span><span className={textCls}>₹{(parseFloat(data.selling_price) || 0) - (parseFloat(data.selling_discount) || 0)}</span>
                  <span>Sizes:</span>
                  <span className={textCls}>
                    {Object.entries(data.sizes).filter(([, q]) => q > 0).map(([s, q]) => `${s}: ${q}`).join(', ') || '—'}
                  </span>
                </div>
                <p className={`text-xs mt-3 ${subtleCls}`}>
                  On Save Bill, {data.qty || 0} unique barcode(s) will be generated for this item.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className={`flex items-center justify-between p-5 border-t ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`}>
          <button
            onClick={() => step > 1 ? setStep(step - 1) : onClose()}
            className={`px-4 py-2 rounded-lg flex items-center gap-2 ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}
            data-testid="wizard-back"
          >
            <ChevronLeft className="w-4 h-4" /> {step === 1 ? 'Cancel' : 'Back'}
          </button>
          {step < 4 ? (
            <button onClick={handleNext} className="px-4 py-2 rounded-lg bg-blue-500 text-white hover:bg-blue-600 flex items-center gap-2" data-testid="wizard-next">
              Next <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button onClick={handleSubmit} className="px-4 py-2 rounded-lg bg-gradient-to-r from-green-500 to-emerald-600 text-white hover:from-green-600 hover:to-emerald-700 flex items-center gap-2" data-testid="wizard-save">
              <Plus className="w-4 h-4" /> Add Item
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default AddItemWizard;
