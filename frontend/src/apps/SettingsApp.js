// Settings App — central place where the shopkeeper can configure the firm
// branding, the printed bill layout, the WhatsApp thank-you template, the
// barcode sticker appearance, and the screen resolution / default theme.
// All values are stored in localStorage via utils/settings.js and consumed
// live by the rest of the app (printReceipt, BarcodeViewer, ResolutionPicker).
import React, { useState, useRef } from 'react';
import axios from 'axios';
import { saveAs } from 'file-saver';
import { toast } from 'sonner';
import {
  Settings as SettingsIcon, Building2, Receipt, MessageCircle, Tag,
  Monitor, Save, RotateCcw, Download, Upload, Trash2, Database,
} from 'lucide-react';
import { AppWrapper, API, confirmAction } from '../App';
import { getSettings, saveSettings, resetSettings, DEFAULT_SETTINGS } from '../utils/settings';
import { RESOLUTIONS, applyResolution } from '../components/ResolutionPicker';
import BillCustomize from '../components/BillCustomize';
import BirthdayWish from '../components/BirthdayWish';
import AlertSettings from '../components/AlertSettings';
import WelcomeScreenSettings from '../components/WelcomeScreenSettings';
import WallpaperSettings from '../components/WallpaperSettings';
import WASettingsModal from '../components/WASettingsModal';
import BarcodeStickerPreview from '../components/BarcodeStickerPreview';

const TABS = [
  { id: 'branding', label: 'Branding', icon: Building2 },
  { id: 'bill',     label: 'Bill Design', icon: Receipt },
  { id: 'whatsapp', label: 'WhatsApp After Sale', icon: MessageCircle },
  { id: 'birthday', label: 'Birthday Wish', icon: MessageCircle },
  { id: 'alerts',   label: 'Alerts', icon: MessageCircle },
  { id: 'welcome',  label: 'Welcome & Wallpaper', icon: MessageCircle },
  { id: 'barcode',  label: 'Barcode Sticker', icon: Tag },
  { id: 'system',   label: 'System', icon: Monitor },
];

const SettingsApp = ({ onBack, isDarkMode, toggleTheme }) => {
  const [active, setActive] = useState('branding');
  const [draft, setDraft] = useState(getSettings);
  const [dirty, setDirty] = useState(false);

  const card = isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-white border-gray-200 shadow-sm';
  const subPanel = isDarkMode ? 'bg-slate-900/40 border-slate-700' : 'bg-slate-50 border-slate-200';
  const input = isDarkMode
    ? 'bg-slate-800 text-slate-100 border-slate-600 placeholder-slate-500'
    : 'bg-white text-slate-900 border-slate-300 placeholder-slate-400';
  const textMain = isDarkMode ? 'text-white' : 'text-slate-900';
  const textSub  = isDarkMode ? 'text-slate-400' : 'text-slate-600';
  const label    = isDarkMode ? 'text-slate-300' : 'text-slate-700';

  const update = (section, key, value) => {
    setDraft(prev => ({ ...prev, [section]: { ...prev[section], [key]: value } }));
    setDirty(true);
  };

  // Helper for nested `bill.fonts.*` / `barcode.fonts.*` updates so the inline
  // font editors next to the preview can mutate one element at a time.
  const updateFont = (section, k, value) => {
    setDraft(prev => ({
      ...prev,
      [section]: {
        ...prev[section],
        fonts: { ...(prev[section]?.fonts || {}), [k]: value },
      },
    }));
    setDirty(true);
  };

  // Same idea but for `bill.layout.*` (border thickness, padding, gaps).
  const updateLayout = (k, value) => {
    setDraft(prev => ({
      ...prev,
      bill: {
        ...prev.bill,
        layout: { ...(prev.bill?.layout || {}), [k]: value },
      },
    }));
    setDirty(true);
  };

  const save = () => {
    saveSettings(draft);
    // Apply the chosen resolution live — SettingsApp writes to the backend
    // settings object, but the actual root-font-size scaling is driven by
    // ResolutionPicker's own localStorage key. Bridge the two so the
    // shopkeeper sees the layout re-scale immediately after Save.
    const resId = draft.display?.resolutionId || '1344x768';
    try {
      window.localStorage?.setItem('rsolns_resolution_id', resId);
      applyResolution(resId);
    } catch { /* silent */ }
    setDirty(false);
    toast.success('Settings saved');
  };

  const reset = async () => {
    const ok = await confirmAction({
      title: 'Reset every setting?',
      message: 'This restores all branding, bill design, WhatsApp, barcode and system settings to factory defaults.',
      confirmText: 'Reset to defaults',
      danger: true,
    });
    if (!ok) return;
    const fresh = resetSettings();
    setDraft(fresh);
    setDirty(false);
    toast.success('Settings reset to defaults');
  };

  // ---- Backup / Data Management handlers (moved from Dashboard) --------
  const handleSaveToFile = async () => {
    try {
      const res = await axios.get(`${API}/export-all`);
      const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
      saveAs(blob, `retail_solutions_backup_${new Date().toISOString().split('T')[0]}.json`);
      toast.success('Backup saved to file');
    } catch (err) {
      toast.error('Export failed');
    }
  };

  const handleRecallFromFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        await axios.post(`${API}/import-all`, data);
        toast.success('Data imported successfully');
      } catch (err) {
        toast.error('Import failed: ' + (err?.message || ''));
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleClearAll = async () => {
    const ok = await confirmAction({
      title: 'Clear all data?',
      message: 'Are you sure you want to clear ALL data? This cannot be undone.',
      confirmText: 'Yes, clear everything',
      danger: true,
    });
    if (!ok) return;
    try {
      await axios.post(`${API}/clear-all`);
      toast.success('All data cleared');
    } catch (err) {
      toast.error('Clear failed');
    }
  };

  // Tiny field helpers ---------------------------------------------------
  const renderText = ({ section, k, label: lbl, ph, type = 'text' }) => (
    <div>
      <label className={`text-xs font-medium ${label}`}>{lbl}</label>
      <input
        type={type}
        value={draft[section]?.[k] ?? ''}
        onChange={(e) => update(section, k, e.target.value)}
        placeholder={ph || DEFAULT_SETTINGS[section]?.[k] || ''}
        className={`mt-1 w-full px-3 py-2 rounded-lg border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500`}
        data-testid={`settings-${section}-${k}`}
      />
    </div>
  );

  const renderBool = ({ section, k, label: lbl }) => (
    <label className={`flex items-center gap-2 p-2 rounded border cursor-pointer ${subPanel}`}>
      <input
        type="checkbox"
        checked={!!draft[section]?.[k]}
        onChange={(e) => update(section, k, e.target.checked)}
        data-testid={`settings-${section}-${k}`}
        className="w-4 h-4 accent-blue-600"
      />
      <span className={`text-sm ${textMain}`}>{lbl}</span>
    </label>
  );

  // Keep the same component between renders, or a box loses focus after
  // every letter typed.
  const fields = useRef({});
  fields.current.renderText = renderText;
  fields.current.renderBool = renderBool;
  const [{ Text, Bool }] = useState(() => ({
    Text: (props) => fields.current.renderText(props),
    Bool: (props) => fields.current.renderBool(props),
  }));

  return (
    <AppWrapper appId="settings" onBack={onBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme}>
      <div data-testid="settings-app">
        <div className={`flex gap-2 mb-3 p-1 rounded-xl border ${card}`}>
          {TABS.map((t) => {
            const Icon = t.icon;
            const isActive = active === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActive(t.id)}
                data-testid={`settings-tab-${t.id}`}
                className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-gradient-to-r from-blue-600 to-indigo-700 text-white shadow'
                    : `${textSub} hover:${isDarkMode ? 'text-white' : 'text-gray-900'}`
                }`}
              >
                <Icon className="w-4 h-4" /> {t.label}
              </button>
            );
          })}
        </div>

        <div className={`rounded-xl border p-5 ${card}`}>
          {/* --- BRANDING --- */}
          {active === 'branding' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Text section="branding" k="firmName" label="Firm Name" />
              <Text section="branding" k="salutation" label="Salutation / Header Line" ph="|| SHREE ||" />
              <div className="md:col-span-2"><Text section="branding" k="addressLine" label="Address Line" /></div>
              <Text section="branding" k="phone" label="Phone" />
              <Text section="branding" k="gstin" label="GSTIN" />
              <Text section="branding" k="cashierCode" label="Default Cashier Code" />
            </div>
          )}

          {/* --- BILL DESIGN --- */}
          {active === 'bill' && (
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-6 items-start">
              {/* LEFT — controls */}
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <Text section="bill" k="title" label="Bill Title" ph="BILL OF SUPPLY" />
                  <Text section="bill" k="exchangeWindow" label="Exchange Window" ph="1.00 PM - 4.00 PM" />
                  <div>
                    <label className={`text-xs font-medium ${label}`}>Paper Size</label>
                    <select
                      value={draft.bill?.paperWidth || '106x146'}
                      onChange={(e) => update('bill', 'paperWidth', e.target.value)}
                      data-testid="settings-bill-paperWidth"
                      className={`mt-1 w-full px-3 py-2 rounded-lg border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
                    >
                      <option value="58mm">58 mm Thermal</option>
                      <option value="80mm">80 mm Thermal</option>
                      <option value="106x146">106 × 146 mm (Recommended)</option>
                      <option value="A5">A5 Plain</option>
                      <option value="custom">Custom (set Width + Height below)</option>
                    </select>
                  </div>
                </div>

                {/* Custom paper width / height — used when Paper Size = Custom */}
                <div className={`p-3 rounded-lg border ${subPanel}`}>
                  <div className={`text-xs font-semibold uppercase tracking-wide ${textSub} mb-2`}>
                    Custom Paper Dimensions (mm)
                    <span className={`ml-2 normal-case font-normal ${textSub}`}>
                      {draft.bill?.paperWidth === 'custom'
                        ? '— active'
                        : '— pick "Custom" above to enable'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={`text-[10px] uppercase tracking-wide ${label}`}>Width (mm)</label>
                      <input
                        type="number" min="40" max="300" step="1"
                        value={draft.bill?.customWidthMm ?? 106}
                        onChange={(e) => update('bill', 'customWidthMm', parseFloat(e.target.value) || 0)}
                        disabled={draft.bill?.paperWidth !== 'custom'}
                        data-testid="settings-bill-customWidthMm"
                        className={`mt-0.5 w-full px-2 py-1.5 rounded-md border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40 disabled:opacity-50`}
                      />
                    </div>
                    <div>
                      <label className={`text-[10px] uppercase tracking-wide ${label}`}>Height (mm) <span className="opacity-60">— 0 = auto/roll</span></label>
                      <input
                        type="number" min="0" max="400" step="1"
                        value={draft.bill?.customHeightMm ?? 146}
                        onChange={(e) => update('bill', 'customHeightMm', parseFloat(e.target.value) || 0)}
                        disabled={draft.bill?.paperWidth !== 'custom'}
                        data-testid="settings-bill-customHeightMm"
                        className={`mt-0.5 w-full px-2 py-1.5 rounded-md border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40 disabled:opacity-50`}
                      />
                    </div>
                  </div>
                  <div className={`text-[11px] mt-2 ${textSub}`}>
                    These mm values are what the printer's <code>@page</code> uses — set them to your physical slip size.
                    Width &lt; 70 mm is treated as thermal-roll (height = auto).
                  </div>
                </div>

                {/* Slip POSITION on the page — pick the anchor edge on each
                    axis, then slide the slip in mm from the OPPOSITE edge.
                    Example: Horizontal = Left + 12 mm → the slip sits 12 mm
                    in from the left edge of the paper. */}
                <div className={`p-3 rounded-lg border ${subPanel}`}>
                  <div className={`text-xs font-semibold uppercase tracking-wide ${textSub} mb-2`}>
                    Slip Position on Paper
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {/* HORIZONTAL */}
                    <div>
                      <label className={`text-[10px] uppercase tracking-wide ${label}`}>Horizontal anchor</label>
                      <div className="flex gap-1 mt-1">
                        {['left', 'center', 'right'].map((v) => (
                          <button
                            key={v}
                            onClick={() => update('bill', 'horizontalAlign', v)}
                            data-testid={`settings-bill-halign-${v}`}
                            className={`flex-1 px-3 py-1.5 rounded-md border text-xs font-semibold capitalize transition-colors ${
                              (draft.bill?.horizontalAlign || 'center') === v
                                ? 'bg-gradient-to-br from-blue-600 to-indigo-700 text-white border-transparent shadow'
                                : isDarkMode ? 'bg-slate-800 text-slate-300 border-slate-600 hover:bg-slate-700' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {v}
                          </button>
                        ))}
                      </div>
                      {(() => {
                        const a = draft.bill?.horizontalAlign || 'center';
                        const hint =
                          a === 'left'   ? 'Distance from LEFT edge (mm)'
                        : a === 'right'  ? 'Distance from RIGHT edge (mm)'
                                         : 'Offset from CENTRE (mm) — + right · − left';
                        return (
                          <div className="mt-2">
                            <label className={`text-[10px] uppercase tracking-wide ${label}`}>{hint}</label>
                            <input
                              type="number" step="0.5"
                              value={draft.bill?.horizontalOffsetMm ?? 0}
                              onChange={(e) => update('bill', 'horizontalOffsetMm', parseFloat(e.target.value) || 0)}
                              data-testid="settings-bill-horizontalOffsetMm"
                              className={`mt-0.5 w-full px-2 py-1.5 rounded-md border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
                            />
                          </div>
                        );
                      })()}
                    </div>
                    {/* VERTICAL */}
                    <div>
                      <label className={`text-[10px] uppercase tracking-wide ${label}`}>
                        Vertical anchor <span className="opacity-60">— fixed-sheet only</span>
                      </label>
                      <div className="flex gap-1 mt-1">
                        {['top', 'center', 'bottom'].map((v) => (
                          <button
                            key={v}
                            onClick={() => update('bill', 'verticalAlign', v)}
                            data-testid={`settings-bill-valign-${v}`}
                            className={`flex-1 px-3 py-1.5 rounded-md border text-xs font-semibold capitalize transition-colors ${
                              (draft.bill?.verticalAlign || 'top') === v
                                ? 'bg-gradient-to-br from-blue-600 to-indigo-700 text-white border-transparent shadow'
                                : isDarkMode ? 'bg-slate-800 text-slate-300 border-slate-600 hover:bg-slate-700' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {v}
                          </button>
                        ))}
                      </div>
                      {(() => {
                        const a = draft.bill?.verticalAlign || 'top';
                        const hint =
                          a === 'top'    ? 'Distance from TOP edge (mm)'
                        : a === 'bottom' ? 'Distance from BOTTOM edge (mm)'
                                         : 'Offset from CENTRE (mm) — + down · − up';
                        return (
                          <div className="mt-2">
                            <label className={`text-[10px] uppercase tracking-wide ${label}`}>{hint}</label>
                            <input
                              type="number" step="0.5"
                              value={draft.bill?.verticalOffsetMm ?? 0}
                              onChange={(e) => update('bill', 'verticalOffsetMm', parseFloat(e.target.value) || 0)}
                              data-testid="settings-bill-verticalOffsetMm"
                              className={`mt-0.5 w-full px-2 py-1.5 rounded-md border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
                            />
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                  <div className={`text-[11px] mt-2 ${textSub}`}>
                    Pick the FIXED side on each axis (anchor), then slide the slip
                    from the UNSELECTED side using the offset in millimetres. Centre
                    anchors accept positive / negative values to fine-tune around
                    the middle. Vertical only applies on fixed-height sizes
                    (106 × 146, A5, or Custom with H &gt; 0).
                  </div>
                </div>

                {/* Per-slip fine-tuning: salary shrink + GR offset. */}
                <div className={`p-3 rounded-lg border ${subPanel}`}>
                  <div className={`text-xs font-semibold uppercase tracking-wide ${textSub} mb-2`}>
                    Salary Slip &amp; GR Slip — fine tuning
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className={`text-[10px] uppercase tracking-wide ${label}`}>
                        Salary Slip scale (%)
                        <span className="opacity-60"> — 100 = unchanged · &lt;100 shrinks</span>
                      </label>
                      <input
                        type="number" min="50" max="150" step="1"
                        value={draft.bill?.salaryScalePct ?? 93}
                        onChange={(e) => update('bill', 'salaryScalePct', parseFloat(e.target.value) || 100)}
                        data-testid="settings-bill-salaryScalePct"
                        className={`mt-0.5 w-full px-2 py-1.5 rounded-md border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
                      />
                      <div className={`text-[11px] mt-1 ${textSub}`}>
                        Scales every font &amp; padding on the printed salary slip
                        evenly (from the centre). Default 93 ≈ 7% smaller.
                      </div>
                    </div>
                    <div>
                      <label className={`text-[10px] uppercase tracking-wide ${label}`}>
                        GR Slip top offset (% of slip height)
                      </label>
                      <input
                        type="number" min="0" max="50" step="0.5"
                        value={draft.bill?.grOffsetPct ?? 5}
                        onChange={(e) => update('bill', 'grOffsetPct', parseFloat(e.target.value) || 0)}
                        data-testid="settings-bill-grOffsetPct"
                        className={`mt-0.5 w-full px-2 py-1.5 rounded-md border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
                      />
                      <div className={`text-[11px] mt-1 ${textSub}`}>
                        Pushes every GR (Goods Return) slip down by this
                        percentage of the slip height. Default 5%.
                      </div>
                    </div>
                  </div>
                </div>

                {/* Top safety inset — fixes salutation getting clipped off the
                    top edge on some printers. Lives next to the paper size
                    knobs since they're the most likely cause. */}
                <div className={`p-3 rounded-lg border ${subPanel}`}>
                  <div className={`text-xs font-semibold uppercase tracking-wide ${textSub} mb-2`}>
                    Top safety inset (mm)
                  </div>
                  <input
                    type="number" min="0" max="20" step="0.5"
                    value={draft.bill?.safetyTopMm ?? 3}
                    onChange={(e) => update('bill', 'safetyTopMm', parseFloat(e.target.value) || 0)}
                    data-testid="settings-bill-safetyTopMm"
                    className={`w-full md:w-48 px-2 py-1.5 rounded-md border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
                  />
                  <div className={`text-[11px] mt-2 ${textSub}`}>
                    Extra blank space above the slip — increase if the
                    <b> || SHREE ||</b> salutation gets clipped off the top of
                    your printed paper. Applied to bill, salary slip and GR
                    slip. Default 3 mm.
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <Bool section="bill" k="showSPColumn" label="Show Salesperson (SP) column" />
                  <Bool section="bill" k="showCompositTaxPayer" label="Show 'COMPOSIT TAX PAYER'" />
                  <Bool section="bill" k="showGoodsNotTaken" label="Show 'Goods once sold will not be taken back'" />
                  <Bool section="bill" k="showExchangeNote" label="Show 'No exchange without barcode labels & bill'" />
                  <Bool section="bill" k="showSalutation" label="Show salutation (|| SHREE ||)" />
                  <Bool section="bill" k="showAddressLine" label="Show address & phone line" />
                  <Bool section="bill" k="showCustomerOnBill" label="Show customer name + phone under title" />
                  <Bool section="bill" k="showGSTIN" label="Show GSTIN footer" />
                </div>

                {/* Layout & Borders editor — every dimension is editable */}
                <div className={`p-3 rounded-lg border ${subPanel}`}>
                  <div className={`text-xs font-semibold uppercase tracking-wide ${textSub} mb-2`}>Layout &amp; Borders (px / mm)</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                    {[
                      ['borderThickness', 'Outer Border (px)', 0, 6, 0.5],
                      ['borderInnerThickness', 'Inner Border (px)', 0, 4, 0.5],
                      ['headPadding', 'Head Padding (px)', 0, 20, 1],
                      ['metaPadding', 'Title Block Padding (px)', 0, 20, 1],
                      ['cellPaddingY', 'Cell Pad Y (px)', 0, 12, 1],
                      ['cellPaddingX', 'Cell Pad X (px)', 0, 16, 1],
                      ['sectionGap', 'Section Gap (mm)', 0, 10, 0.5],
                    ].map(([k, lbl, mn, mx, st]) => (
                      <div key={k}>
                        <label className={`text-[10px] uppercase tracking-wide ${label}`}>{lbl}</label>
                        <input
                          type="number"
                          step={st}
                          min={mn}
                          max={mx}
                          value={draft.bill?.layout?.[k] ?? DEFAULT_SETTINGS.bill.layout?.[k] ?? 0}
                          onChange={(e) => updateLayout(k, parseFloat(e.target.value) || 0)}
                          data-testid={`settings-bill-layout-${k}`}
                          className={`mt-0.5 w-full px-2 py-1 rounded-md border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
                        />
                      </div>
                    ))}
                  </div>
                  <div className={`text-[11px] mt-2 ${textSub}`}>
                    Set Outer / Inner Border to <code>0</code> to print without any boundary lines.
                  </div>
                </div>
                <div>
                  <label className={`text-xs font-medium ${label}`}>Extra Footer Note (optional)</label>
                  <textarea
                    value={draft.bill?.footerNote ?? ''}
                    onChange={(e) => update('bill', 'footerNote', e.target.value)}
                    rows={2}
                    className={`mt-1 w-full px-3 py-2 rounded-lg border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
                    data-testid="settings-bill-footerNote"
                  />
                </div>

                {/* Inline font editor */}
                <div className={`p-3 rounded-lg border ${subPanel}`}>
                  <div className={`text-xs font-semibold uppercase tracking-wide ${textSub} mb-2`}>Font Sizes (pt) — adjust live</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                    {[
                      ['salutation','Salutation'], ['firm','Firm Name'], ['address','Address'],
                      ['title','Bill Title'], ['customer','Customer Name'], ['meta','Bill No / Date'],
                      ['itemHeader','Item Header'], ['itemRow','Item Row'],
                      ['partDesc','Brand · Fit · Colour'], ['partBc','Barcode under item'],
                      ['pay','Cash Paid'], ['totals','Totals'], ['grandTotal','G.Total'],
                      ['terms','Footer Terms'], ['cashier','Cashier'], ['gstin','GSTIN'],
                    ].map(([k, lbl]) => (
                      <div key={k}>
                        <label className={`text-[10px] uppercase tracking-wide ${label}`}>{lbl}</label>
                        <input
                          type="number"
                          step="0.5"
                          min="5"
                          max="40"
                          value={draft.bill?.fonts?.[k] ?? DEFAULT_SETTINGS.bill.fonts[k]}
                          onChange={(e) => updateFont('bill', k, parseFloat(e.target.value) || 0)}
                          data-testid={`settings-bill-font-${k}`}
                          className={`mt-0.5 w-full px-2 py-1 rounded-md border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
                        />
                      </div>
                    ))}
                  </div>
                  <div className={`text-[11px] mt-2 ${textSub}`}>
                    Tip: numbers are in points (pt). The preview on the right updates as you type.
                  </div>
                </div>
              </div>

              {/* RIGHT — live preview */}
              <div className="lg:sticky lg:top-2">
                <div className={`text-xs font-semibold uppercase tracking-wide ${textSub} mb-2 flex items-center justify-between`}>
                  <span>Live Preview</span>
                  <span className={`text-[10px] ${textSub}`}>{(draft.bill?.paperWidth || '106x146').toUpperCase()}</span>
                </div>
              </div>
            </div>
          )}

          {active === 'bill' && (
            <div className="mt-4">
              <BillCustomize draft={draft} onChange={(section, value) => { setDraft((prev) => ({ ...prev, [section]: value })); setDirty(true); }} />
            </div>
          )}

          {active === 'welcome' && <><WelcomeScreenSettings isDarkMode={isDarkMode} /><WallpaperSettings isDarkMode={isDarkMode} /></>}


          {/* --- WHATSAPP --- */}
          {active === 'whatsapp' && (
            <div className="space-y-4">
              <Bool section="whatsapp" k="enabled" label="Ask to send a WhatsApp message after each sale" />
              <WASettingsModal inline open isDarkMode={isDarkMode} />
            </div>
          )}

          {active === 'alerts' && (
            <AlertSettings draft={draft} isDarkMode={isDarkMode} onChange={(value) => { setDraft((prev) => ({ ...prev, alerts: value })); setDirty(true); }} />
          )}

          {active === 'birthday' && (
            <BirthdayWish draft={draft} isDarkMode={isDarkMode} onChange={(value) => { setDraft((prev) => ({ ...prev, birthday: value })); setDirty(true); }} />
          )}

          {/* --- BARCODE STICKER --- */}
          {active === 'barcode' && (
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-6 items-start">
              <div className="space-y-4">
                <Bool section="barcode" k="showFirmName" label="Print firm name on sticker top" />
                <div>
                  <label className={`text-xs font-medium ${label}`}>Barcode Bar Height (mm)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="3"
                    max="20"
                    value={draft.barcode?.barcodeHeightMm ?? 6.5}
                    onChange={(e) => update('barcode', 'barcodeHeightMm', parseFloat(e.target.value) || 6.5)}
                    className={`mt-1 w-full md:w-48 px-3 py-2 rounded-lg border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
                    data-testid="settings-barcode-height"
                  />
                </div>

                <div>
                  <label className={`text-xs font-medium ${label}`}>Below-barcode side spacing (mm)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="15"
                    value={draft.barcode?.belowSideInsetMm ?? 1}
                    onChange={(e) => update('barcode', 'belowSideInsetMm', parseFloat(e.target.value) || 0)}
                    className={`mt-1 w-full md:w-48 px-3 py-2 rounded-lg border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
                    data-testid="settings-barcode-side-inset"
                  />
                  <div className={`text-[11px] mt-1 ${textSub}`}>
                    Inset applied on both sides of the row below the barcode (Brand/Item/Fit on the left ·
                    Size/MRP on the right). Increase to pull both columns closer to the centre.
                  </div>
                </div>

                {/* Inline font editor — every visible element on the sticker */}
                <div className={`p-3 rounded-lg border ${subPanel}`}>
                  <div className={`text-xs font-semibold uppercase tracking-wide ${textSub} mb-2`}>Font Sizes (pt) — adjust live</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                    {[
                      ['firm', 'Firm Name'], ['code', 'Code Number'],
                      ['brand', 'Brand'], ['item', 'Item'],
                      ['fit', 'Fit'], ['size', 'Size'], ['mrp', 'MRP'],
                    ].map(([k, lbl]) => (
                      <div key={k}>
                        <label className={`text-[10px] uppercase tracking-wide ${label}`}>{lbl}</label>
                        <input
                          type="number"
                          step="0.5"
                          min="3"
                          max="30"
                          value={draft.barcode?.fonts?.[k] ?? DEFAULT_SETTINGS.barcode.fonts[k]}
                          onChange={(e) => updateFont('barcode', k, parseFloat(e.target.value) || 0)}
                          data-testid={`settings-barcode-font-${k}`}
                          className={`mt-0.5 w-full px-2 py-1 rounded-md border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className={`p-3 rounded-lg border ${subPanel} text-xs ${textSub}`}>
                  <b>Sticker layout (active):</b> Brand · Item · Fit on the left column · Size and ₹MRP on the right column. The 7-digit
                  barcode encodes: source (1=PO, 2=CO) + fit (1-digit hash) + colour (1-digit hash) + item (2-digit hash) + size rank (2 digits, S=01, M=02, L=03 …).
                </div>
              </div>

              {/* RIGHT — live preview */}
              <div className="lg:sticky lg:top-2 flex flex-col items-center gap-2">
                <div className={`text-xs font-semibold uppercase tracking-wide ${textSub}`}>Live Preview</div>
                <div className={`p-4 rounded-lg border ${subPanel}`} data-testid="settings-barcode-preview">
                  <BarcodeStickerPreview settings={draft} scale={3.2} />
                </div>
                <div className={`text-[11px] ${textSub}`}>Sample SKU · scaled for screen</div>
              </div>
            </div>
          )}

          {/* --- SYSTEM (Screen + Theme + Save/Recall + Data Management) --- */}
          {active === 'system' && (
            <div className="space-y-6">
              {/* GST Rates — Input (purchase) + Output (sale) */}
              <div className={`p-4 rounded-lg border ${subPanel}`} data-testid="settings-tax-panel">
                <div className={`text-xs font-semibold uppercase tracking-wide ${textSub} mb-2 flex items-center gap-2`}>
                  <Receipt className="w-4 h-4" /> GST Rates
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className={`text-xs font-medium ${label}`}>Input GST Rate (%) — Purchase</label>
                    <input
                      type="number" min="0" max="100" step="0.01"
                      value={draft.tax?.inputGstRate ?? 5}
                      onChange={(e) => update('tax', 'inputGstRate', parseFloat(e.target.value) || 0)}
                      data-testid="settings-tax-inputGstRate"
                      className={`mt-1 w-full px-3 py-2 rounded-lg border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
                    />
                    <div className={`text-[11px] mt-1 ${textSub}`}>
                      Auto-fills the CGST/SGST fields in the Purchase wizard (split evenly).
                    </div>
                  </div>
                  <div>
                    <label className={`text-xs font-medium ${label}`}>Output GST Rate (%) — Sale / POS</label>
                    <input
                      type="number" min="0" max="100" step="0.01"
                      value={draft.tax?.outputGstRate ?? 1}
                      onChange={(e) => update('tax', 'outputGstRate', parseFloat(e.target.value) || 0)}
                      data-testid="settings-tax-outputGstRate"
                      className={`mt-1 w-full px-3 py-2 rounded-lg border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
                    />
                    <div className={`text-[11px] mt-1 ${textSub}`}>
                      Used at billing: taxable = total ÷ (1 + rate/100).
                    </div>
                  </div>
                </div>
              </div>

              {/* Security — login passwords per role */}
              <div className={`p-4 rounded-lg border ${subPanel}`} data-testid="settings-auth-panel">
                <div className={`text-xs font-semibold uppercase tracking-wide ${textSub} mb-2 flex items-center gap-2`}>
                  <SettingsIcon className="w-4 h-4" /> Login Passwords
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className={`text-xs font-medium ${label}`}>Hub (Admin) Password</label>
                    <input
                      type="text"
                      value={draft.auth?.hubPassword ?? ''}
                      placeholder="Leave blank to keep current"
                      onChange={(e) => update('auth', 'hubPassword', e.target.value)}
                      data-testid="settings-auth-hubPassword"
                      className={`mt-1 w-full px-3 py-2 rounded-lg border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
                    />
                  </div>
                  <div>
                    <label className={`text-xs font-medium ${label}`}>Cashier Password</label>
                    <input
                      type="text"
                      value={draft.auth?.cashierPassword ?? ''}
                      placeholder="Leave blank to keep current"
                      onChange={(e) => update('auth', 'cashierPassword', e.target.value)}
                      data-testid="settings-auth-cashierPassword"
                      className={`mt-1 w-full px-3 py-2 rounded-lg border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
                    />
                  </div>
                  <div>
                    <label className={`text-xs font-medium ${label}`}>Purchase Password</label>
                    <input
                      type="text"
                      value={draft.auth?.purchasePassword ?? ''}
                      placeholder="Leave blank to keep current"
                      onChange={(e) => update('auth', 'purchasePassword', e.target.value)}
                      data-testid="settings-auth-purchasePassword"
                      className={`mt-1 w-full px-3 py-2 rounded-lg border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
                    />
                  </div>
                  <div>
                    <label className={`text-xs font-medium ${label}`}>Daily Business Password</label>
                    <input type="text" value={draft.auth?.dailyPassword === '__off__' ? '' : draft.auth?.dailyPassword ?? ''} placeholder="Leave blank to keep current"
                      onChange={(e) => update('auth', 'dailyPassword', e.target.value)} data-testid="settings-auth-dailyPassword"
                      className={`mt-1 w-full px-3 py-2 rounded-lg border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`} />
                    <label className={`mt-1 flex items-center gap-2 text-xs ${label}`}>
                      <input type="checkbox" checked={draft.auth?.dailyPassword === '__off__'} onChange={(e) => update('auth', 'dailyPassword', e.target.checked ? '__off__' : '')} /> Remove this password
                    </label>
                  </div>
                  <div>
                    <label className={`text-xs font-medium ${label}`}>CO Purchase Password</label>
                    <input type="text" value={draft.auth?.coPurchasePassword === '__off__' ? '' : draft.auth?.coPurchasePassword ?? ''} placeholder="Leave blank to keep current"
                      onChange={(e) => update('auth', 'coPurchasePassword', e.target.value)} data-testid="settings-auth-coPurchasePassword"
                      className={`mt-1 w-full px-3 py-2 rounded-lg border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`} />
                    <label className={`mt-1 flex items-center gap-2 text-xs ${label}`}>
                      <input type="checkbox" checked={draft.auth?.coPurchasePassword === '__off__'} onChange={(e) => update('auth', 'coPurchasePassword', e.target.checked ? '__off__' : '')} /> Remove this password
                    </label>
                  </div>
                </div>
                <div className={`text-[11px] mt-2 ${textSub}`}>
                  Passwords are stored in MongoDB and apply on the next login from any device. Default Admin: <code>ADMIN</code> · Cashier: <code>CASHIER</code> · Purchase: <code>PO</code>. Daily Business and CO Purchase open without a password until you set one.
                </div>
              </div>

              {/* Screen + theme */}
              <div className="space-y-4">
                <div>
                  <label className={`text-xs font-medium ${label}`}>Screen Resolution</label>
                  <select
                    value={draft.display?.resolutionId || '1344x768'}
                    onChange={(e) => update('display', 'resolutionId', e.target.value)}
                    data-testid="settings-display-resolution"
                    className={`mt-1 w-full md:w-64 px-3 py-2 rounded-lg border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
                  >
                    {RESOLUTIONS.map((r) => (
                      <option key={r.id} value={r.id}>{r.label}</option>
                    ))}
                  </select>
                  <div className={`text-[11px] mt-1 ${textSub}`}>
                    Applies immediately when you click <b>Save Settings</b> — every screen (and every app) re-scales to the chosen dimension.
                  </div>
                </div>
                <div>
                  <label className={`text-xs font-medium ${label}`}>Default Theme</label>
                  <div className="flex gap-2 mt-1">
                    {['light', 'dark'].map((mode) => (
                      <button
                        key={mode}
                        onClick={() => update('display', 'defaultTheme', mode)}
                        data-testid={`settings-display-theme-${mode}`}
                        className={`px-4 py-2 rounded-lg border text-sm font-medium transition-colors ${
                          draft.display?.defaultTheme === mode
                            ? 'bg-gradient-to-br from-blue-600 to-indigo-700 text-white border-transparent shadow'
                            : isDarkMode
                            ? 'bg-slate-800 text-slate-200 border-slate-600 hover:bg-slate-700'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {mode.charAt(0).toUpperCase() + mode.slice(1)}
                      </button>
                    ))}
                  </div>
                  <div className={`text-[11px] mt-1 ${textSub}`}>
                    Applies on next login / reload. Toggle anytime with the Light / Dark button in the app top bar.
                  </div>
                </div>
              </div>

              {/* Save / Recall backup file */}
              <div className={`p-4 rounded-lg border ${subPanel}`}>
                <div className={`text-xs font-semibold uppercase tracking-wide ${textSub} mb-2 flex items-center gap-2`}>
                  <Database className="w-4 h-4" /> Backup & Restore
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={handleSaveToFile}
                    data-testid="settings-save-to-file-btn"
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm transition-all ${isDarkMode ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30' : 'bg-green-100 text-green-700 hover:bg-green-200'}`}
                  >
                    <Download className="w-4 h-4" /> Save to File
                  </button>
                  <label className={`flex items-center gap-2 px-4 py-2 rounded-lg cursor-pointer text-sm transition-all ${isDarkMode ? 'bg-blue-500/20 text-blue-400 hover:bg-blue-500/30' : 'bg-blue-100 text-blue-700 hover:bg-blue-200'}`}
                    data-testid="settings-recall-from-file-btn">
                    <Upload className="w-4 h-4" /> Recall from File
                    <input type="file" accept=".json" onChange={handleRecallFromFile} className="hidden" />
                  </label>
                </div>
                <div className={`text-[11px] mt-2 ${textSub}`}>
                  Downloads / restores a full JSON snapshot of every record (purchases, sales, customers, employees, settings…).
                </div>
              </div>

              {/* Desktop app panel — visible only inside Electron. Shows the
                  app version + a Take Snapshot Now button + a link that opens
                  the snapshots folder in File Explorer. */}
              <DesktopAppPanel textSub={textSub} subPanel={subPanel} isDarkMode={isDarkMode} />

              {/* One-off barcode migration */}
              <div className={`p-4 rounded-lg border ${subPanel}`}>
                <div className={`text-xs font-semibold uppercase tracking-wide ${textSub} mb-2 flex items-center gap-2`}>
                  <Tag className="w-4 h-4" /> Legacy Barcode Migration
                </div>
                <div className={`text-[12px] mb-3 ${textSub}`}>
                  Rewrites every existing barcode in Purchase + CO Purchase records from the old 8-digit format to the current 7-digit format (10-digit codes are left as they are). Per-piece status (in stock / sold / returned) is preserved. Run once after upgrading; idempotent.
                  <br/><b>Reprint stickers</b> for in-stock pieces from each purchase's <i>View Barcode</i> screen afterwards.
                </div>
                <button
                  onClick={async () => {
                    const ok = await confirmAction({
                      title: 'Migrate every existing barcode?',
                      message: 'Re-codes old 8-digit barcodes to the 7-digit format. Preserves status fields and is safe to re-run.',
                      confirmText: 'Migrate barcodes',
                    });
                    if (!ok) return;
                    try {
                      const res = await axios.post(`${API}/admin/regenerate-barcodes`);
                      const d = res.data || {};
                      toast.success(`Migrated ${d.updated_pieces || 0} pieces across ${(d.updated_purchases || 0) + (d.updated_co_purchases || 0)} entries`);
                      console.log('Barcode migration details:', d);
                    } catch (e) {
                      toast.error('Migration failed: ' + (e?.message || ''));
                    }
                  }}
                  data-testid="settings-regen-barcodes-btn"
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm transition-all ${isDarkMode ? 'bg-amber-500/20 text-amber-300 hover:bg-amber-500/30' : 'bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-100'}`}
                >
                  <Tag className="w-4 h-4" /> Re-generate Barcodes (one-off)
                </button>
              </div>

              {/* Data Management */}
              <div className={`p-4 rounded-lg border ${subPanel}`}>
                <div className={`text-xs font-semibold uppercase tracking-wide ${textSub} mb-2 flex items-center gap-2`}>
                  <Database className="w-4 h-4" /> Data Management
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={handleSaveToFile}
                    data-testid="settings-export-all-btn"
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm transition-all ${isDarkMode ? 'bg-blue-500/20 text-blue-400 hover:bg-blue-500/30' : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-100'}`}
                  >
                    <Download className="w-4 h-4" /> Export All Data
                  </button>
                  <label className={`flex items-center gap-2 px-4 py-2 rounded-lg cursor-pointer text-sm transition-all ${isDarkMode ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-100'}`}
                    data-testid="settings-import-data-btn">
                    <Upload className="w-4 h-4" /> Import Data
                    <input type="file" accept=".json" onChange={handleRecallFromFile} className="hidden" />
                  </label>
                  <button
                    onClick={handleClearAll}
                    data-testid="settings-clear-all-btn"
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm transition-all ${isDarkMode ? 'bg-red-500/20 text-red-400 hover:bg-red-500/30' : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-100'}`}
                  >
                    <Trash2 className="w-4 h-4" /> Clear All Data
                  </button>
                </div>
                <div className={`text-[11px] mt-2 ${textSub}`}>
                  <b>Warning:</b> Clear All Data wipes every record on the server — use only after a successful "Save to File".
                </div>
              </div>
            </div>
          )}

          {/* --- Save bar --- */}
          <div className={`flex items-center justify-between mt-6 pt-4 border-t ${isDarkMode ? 'border-slate-700' : 'border-slate-200'}`}>
            <div className={`text-xs ${textSub}`}>
              {dirty ? <span className="text-amber-500 font-semibold">Unsaved changes</span> : 'All changes saved'}
            </div>
            <div className="flex gap-2">
              <button
                onClick={reset}
                className="px-4 py-2 rounded-lg bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 text-sm flex items-center gap-1"
                data-testid="settings-reset-btn"
              >
                <RotateCcw className="w-4 h-4" /> Reset
              </button>
              <button
                onClick={save}
                disabled={!dirty}
                data-testid="settings-save-btn"
                className="px-5 py-2 rounded-lg bg-gradient-to-br from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white font-semibold text-sm flex items-center gap-1 disabled:opacity-50 shadow"
              >
                <Save className="w-4 h-4" /> Save Settings
              </button>
            </div>
          </div>
        </div>
      </div>
    </AppWrapper>
  );
};

// Tiny passive icon export for App.js dashboard tile.
export { SettingsIcon };
export default SettingsApp;

// ---------------------------------------------------------------------------
// DesktopAppPanel
//
// Renders only when the app is running inside Electron (i.e. window.rsoln
// was exposed by the preload script). Shows the installed version, the
// snapshots folder, and lets the shopkeeper take an on-demand snapshot
// without waiting for the 12-hour timer.
// ---------------------------------------------------------------------------
function DesktopAppPanel({ textSub, subPanel, isDarkMode }) {
  const isDesktop = typeof window !== 'undefined' && window.rsoln && window.rsoln.isDesktop;
  const [version, setVersion] = React.useState('');
  const [snapDir, setSnapDir] = React.useState('');
  const [dataDir, setDataDir] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [intervalMin, setIntervalMin] = React.useState(720); // default 12h
  const [maxSnaps, setMaxSnaps] = React.useState(10);
  const [savingCfg, setSavingCfg] = React.useState(false);

  // Presets shown in the dropdown — the shopkeeper picked this list:
  // 1 min, 5 min, 15 min, 30 min, 1 h. Larger presets are kept for users
  // that want less frequent snapshots. Custom typed value goes up to a
  // week (10080 min) — see snapshot.js MAX_INTERVAL_MINUTES.
  const INTERVAL_PRESETS = [
    { label: 'Every 1 minute', value: 1 },
    { label: 'Every 5 minutes', value: 5 },
    { label: 'Every 15 minutes', value: 15 },
    { label: 'Every 30 minutes', value: 30 },
    { label: 'Every 1 hour', value: 60 },
    { label: 'Every 2 hours', value: 120 },
    { label: 'Every 4 hours', value: 240 },
    { label: 'Every 6 hours', value: 360 },
    { label: 'Every 12 hours (default)', value: 720 },
    { label: 'Every 24 hours', value: 1440 },
  ];

  React.useEffect(() => {
    if (!isDesktop) return;
    window.rsoln.getAppVersion().then(setVersion).catch(() => {});
    window.rsoln.getSnapshotDir().then(setSnapDir).catch(() => {});
    if (window.rsoln.getDataDir) {
      window.rsoln.getDataDir().then(setDataDir).catch(() => {});
    }
    if (window.rsoln.getSnapshotConfig) {
      window.rsoln.getSnapshotConfig().then((cfg) => {
        if (cfg && typeof cfg.intervalMinutes === 'number') setIntervalMin(cfg.intervalMinutes);
        if (cfg && typeof cfg.maxSnapshots === 'number') setMaxSnaps(cfg.maxSnapshots);
      }).catch(() => {});
    }
  }, [isDesktop]);

  // Helper — declared BEFORE the early-return branch below so it's available
  // in preview mode too (function expressions aren't hoisted like `function`
  // declarations, so referencing it before this line throws
  // "Cannot access 'humanInterval' before initialization").
  const humanInterval = (m) => {
    if (m < 60) return `${m} min`;
    const h = m / 60;
    return Number.isInteger(h) ? `${h} h` : `${h.toFixed(1)} h`;
  };

  if (!isDesktop) {
    // Preview mode — the panel isn't functional in the browser (no local
    // backend, no local filesystem access) but we still render the UI so
    // the shopkeeper can SEE what they'll get after building the .exe.
    // Buttons are disabled with a hint on hover.
    return (
      <div className={`p-4 rounded-lg border ${subPanel}`} data-testid="settings-desktop-panel-preview">
        <div className={`text-xs font-semibold uppercase tracking-wide ${textSub} mb-2 flex items-center gap-2`}>
          <Monitor className="w-4 h-4" /> Desktop App
          <span className={`ml-2 normal-case tracking-normal text-[10px] px-2 py-0.5 rounded-full ${isDarkMode ? 'bg-amber-500/20 text-amber-300' : 'bg-amber-100 text-amber-800'}`}>
            Web preview — buttons work only in the installed Windows app
          </span>
        </div>
        <div className={`text-[12px] mb-3 ${textSub}`}>
          After you build and install <b>Retail Solutions Setup 1.0.0.exe</b>,
          this panel becomes fully live: the two buttons below open the exact
          folder on the shopkeeper's PC where the auto-save JSON files land,
          and the schedule dropdown controls how often those files are written.
        </div>
        <div className={`mb-2`}>
          <div className={`text-[10px] uppercase tracking-wide ${textSub} mb-0.5`}>Data folder (database, uploads, logs) — sample path</div>
          <div className={`text-[11px] font-mono break-all ${textSub}`}>C:\Users\&lt;you&gt;\AppData\Roaming\Retail Solutions\</div>
        </div>
        <div className={`mb-2`}>
          <div className={`text-[10px] uppercase tracking-wide ${textSub} mb-0.5`}>Snapshots folder (auto-backups — will keep last {maxSnaps})</div>
          <div className={`text-[11px] font-mono break-all ${textSub}`}>C:\Users\&lt;you&gt;\AppData\Roaming\Retail Solutions\snapshots\</div>
        </div>

        <div className={`mt-4 p-3 rounded-lg border ${isDarkMode ? 'bg-slate-900/40 border-slate-700' : 'bg-white border-slate-200'}`}>
          <div className={`text-[11px] font-semibold uppercase tracking-wide ${textSub} mb-2`}>Auto-save Schedule (preview)</div>
          <label className={`text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>How often to auto-save</label>
          <select
            value={intervalMin}
            onChange={(e) => setIntervalMin(parseInt(e.target.value, 10))}
            data-testid="settings-autosave-interval-select"
            className={`mt-1 w-full px-3 py-2 rounded-lg border text-sm ${isDarkMode ? 'bg-slate-800 text-slate-100 border-slate-600' : 'bg-white text-slate-900 border-slate-300'}`}
          >
            {INTERVAL_PRESETS.map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
          <div className={`text-[11px] mt-1 ${textSub}`}>
            Current: every <b>{humanInterval(intervalMin)}</b>. Once installed,
            the change applies immediately and survives restarts.
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mt-3">
          <button
            disabled
            data-testid="settings-desktop-snapshot-now-btn"
            title="Only works inside the installed .exe"
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm opacity-50 cursor-not-allowed ${isDarkMode ? 'bg-sky-500/20 text-sky-300' : 'bg-sky-50 text-sky-700 border border-sky-100'}`}
          >
            <Save className="w-4 h-4" /> Take Snapshot Now
          </button>
          <button
            disabled
            data-testid="settings-desktop-open-data-folder-btn"
            title="Only works inside the installed .exe"
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm opacity-50 cursor-not-allowed ${isDarkMode ? 'bg-emerald-500/20 text-emerald-300' : 'bg-emerald-50 text-emerald-700 border border-emerald-100'}`}
          >
            <Database className="w-4 h-4" /> Open Data Folder
          </button>
          <button
            disabled
            data-testid="settings-desktop-open-snapshot-folder-btn"
            title="Only works inside the installed .exe"
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm opacity-50 cursor-not-allowed ${isDarkMode ? 'bg-slate-700 text-slate-200' : 'bg-slate-100 text-slate-700 border border-slate-200'}`}
          >
            <Upload className="w-4 h-4" /> Open Snapshot Folder
          </button>
        </div>
      </div>
    );
  }

  const takeSnapshot = async () => {
    setBusy(true);
    try {
      const p = await window.rsoln.snapshotNow();
      toast.success('Snapshot saved: ' + p.split(/[\\/]/).pop());
    } catch (e) {
      toast.error('Snapshot failed: ' + (e?.message || e));
    } finally {
      setBusy(false);
    }
  };

  const openSnapshotFolder = async () => {
    try { await window.rsoln.openSnapshotDir(); }
    catch (e) { toast.error('Could not open folder'); }
  };

  const openDataFolder = async () => {
    try {
      if (window.rsoln.openDataDir) {
        await window.rsoln.openDataDir();
      } else {
        toast.error('This app version does not support opening the data folder');
      }
    } catch (e) { toast.error('Could not open folder'); }
  };

  const applyConfig = async (nextInterval, nextMax) => {
    if (!window.rsoln.setSnapshotConfig) return;
    setSavingCfg(true);
    try {
      const saved = await window.rsoln.setSnapshotConfig({
        intervalMinutes: nextInterval,
        maxSnapshots: nextMax,
      });
      if (saved) {
        if (typeof saved.intervalMinutes === 'number') setIntervalMin(saved.intervalMinutes);
        if (typeof saved.maxSnapshots === 'number') setMaxSnaps(saved.maxSnapshots);
      }
      toast.success('Auto-save schedule updated');
    } catch (e) {
      toast.error('Could not update auto-save schedule');
    } finally {
      setSavingCfg(false);
    }
  };

  return (
    <div className={`p-4 rounded-lg border ${subPanel}`}>
      <div className={`text-xs font-semibold uppercase tracking-wide ${textSub} mb-2 flex items-center gap-2`}>
        <Monitor className="w-4 h-4" /> Desktop App
      </div>
      <div className={`text-[12px] mb-3 ${textSub}`}>
        Retail Solutions desktop <b>v{version || '—'}</b>. Auto-updates check
        GitHub Releases every few hours; you'll be prompted to restart when a
        new version is ready. The app also writes an automatic JSON snapshot
        of your entire database on the schedule you choose below — keep the
        last {maxSnaps} and restore any of them via <i>Recall from File</i>.
      </div>

      {dataDir && (
        <div className="mb-2">
          <div className={`text-[10px] uppercase tracking-wide ${textSub} mb-0.5`}>Data folder (database, uploads, logs)</div>
          <div className={`text-[11px] font-mono break-all ${textSub}`}>{dataDir}</div>
        </div>
      )}
      {snapDir && (
        <div className="mb-2">
          <div className={`text-[10px] uppercase tracking-wide ${textSub} mb-0.5`}>Snapshots folder (auto-backups — currently keeping last {maxSnaps})</div>
          <div className={`text-[11px] font-mono break-all ${textSub}`}>{snapDir}</div>
        </div>
      )}

      {/* Auto-save timing selector — the shopkeeper picks how often the JSON
          snapshot is taken. The change persists across restarts because the
          value is written to %APPDATA%\Retail Solutions\snapshot-config.json */}
      <div className={`mt-4 p-3 rounded-lg border ${isDarkMode ? 'bg-slate-900/40 border-slate-700' : 'bg-white border-slate-200'}`}>
        <div className={`text-[11px] font-semibold uppercase tracking-wide ${textSub} mb-2`}>Auto-save Schedule</div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className={`text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>How often to auto-save</label>
            <select
              value={INTERVAL_PRESETS.some((p) => p.value === intervalMin) ? intervalMin : 'custom'}
              onChange={(e) => {
                const v = e.target.value;
                if (v === 'custom') return; // leave the input below for the user
                const num = parseInt(v, 10);
                setIntervalMin(num);
                applyConfig(num, maxSnaps);
              }}
              disabled={savingCfg}
              data-testid="settings-autosave-interval-select"
              className={`mt-1 w-full px-3 py-2 rounded-lg border text-sm ${isDarkMode ? 'bg-slate-800 text-slate-100 border-slate-600' : 'bg-white text-slate-900 border-slate-300'} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
            >
              {INTERVAL_PRESETS.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
              <option value="custom">Custom…</option>
            </select>
            <div className={`text-[11px] mt-1 ${textSub}`}>
              Current: every <b>{humanInterval(intervalMin)}</b>. Change applies immediately — the next snapshot lands after this interval.
            </div>
          </div>
          <div>
            <label className={`text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>Custom interval (minutes)</label>
            <div className="flex gap-2 mt-1">
              <input
                type="number" min="1" max="10080" step="1"
                value={intervalMin}
                onChange={(e) => setIntervalMin(Math.max(1, parseInt(e.target.value, 10) || 1))}
                data-testid="settings-autosave-interval-custom"
                className={`flex-1 px-3 py-2 rounded-lg border text-sm ${isDarkMode ? 'bg-slate-800 text-slate-100 border-slate-600' : 'bg-white text-slate-900 border-slate-300'} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
              />
              <button
                onClick={() => applyConfig(intervalMin, maxSnaps)}
                disabled={savingCfg}
                data-testid="settings-autosave-apply-btn"
                className={`px-3 rounded-lg text-sm font-semibold shadow ${isDarkMode ? 'bg-indigo-500/80 hover:bg-indigo-500 text-white' : 'bg-indigo-600 hover:bg-indigo-500 text-white'} disabled:opacity-60`}
              >
                Apply
              </button>
            </div>
            <div className={`text-[11px] mt-1 ${textSub}`}>
              Range 1 – 10 080 min (7 days). Use for values not in the dropdown.
            </div>
          </div>
        </div>
        <div className="mt-3">
          <label className={`text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>How many snapshots to keep</label>
          <div className="flex gap-2 mt-1 items-center">
            <input
              type="number" min="1" max="100" step="1"
              value={maxSnaps}
              onChange={(e) => setMaxSnaps(Math.max(1, Math.min(100, parseInt(e.target.value, 10) || 1)))}
              data-testid="settings-autosave-max-snapshots"
              className={`w-32 px-3 py-2 rounded-lg border text-sm ${isDarkMode ? 'bg-slate-800 text-slate-100 border-slate-600' : 'bg-white text-slate-900 border-slate-300'} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
            />
            <button
              onClick={() => applyConfig(intervalMin, maxSnaps)}
              disabled={savingCfg}
              data-testid="settings-autosave-apply-max-btn"
              className={`px-3 py-2 rounded-lg text-sm font-semibold shadow ${isDarkMode ? 'bg-indigo-500/80 hover:bg-indigo-500 text-white' : 'bg-indigo-600 hover:bg-indigo-500 text-white'} disabled:opacity-60`}
            >
              Save
            </button>
            <span className={`text-[11px] ${textSub}`}>Older snapshots are deleted first when this limit is exceeded.</span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mt-3">
        <button
          onClick={takeSnapshot}
          disabled={busy}
          data-testid="settings-desktop-snapshot-now-btn"
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm transition-all disabled:opacity-60 ${isDarkMode ? 'bg-sky-500/20 text-sky-300 hover:bg-sky-500/30' : 'bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-100'}`}
        >
          <Save className="w-4 h-4" /> {busy ? 'Saving…' : 'Take Snapshot Now'}
        </button>
        <button
          onClick={openDataFolder}
          data-testid="settings-desktop-open-data-folder-btn"
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm transition-all ${isDarkMode ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-100'}`}
          title="Opens the folder where all your data (database, snapshots, uploads, logs) is saved"
        >
          <Database className="w-4 h-4" /> Open Data Folder
        </button>
        <button
          onClick={openSnapshotFolder}
          data-testid="settings-desktop-open-snapshot-folder-btn"
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm transition-all ${isDarkMode ? 'bg-slate-700 text-slate-200 hover:bg-slate-600' : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'}`}
          title="Opens just the snapshots sub-folder"
        >
          <Upload className="w-4 h-4" /> Open Snapshot Folder
        </button>
      </div>
    </div>
  );
}
