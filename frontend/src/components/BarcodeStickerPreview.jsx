// Live barcode-sticker preview for Settings → Barcode Sticker. Mirrors the
// printable sticker layout used by BarcodeViewer.jsx and the print template
// in shared.js: firm-name banner on top, barcode bars + numeric code below,
// then a two-column body with Brand / Item / Fit on the left and Size / MRP
// on the right. Every visible text element draws its font size from the
// in-progress settings draft so inline editors update the preview instantly.
import React, { useMemo } from 'react';
import Barcode from 'react-barcode';

const SAMPLE = {
  code: '10501038',          // 8-digit example matching the new scheme
  brand: 'LEVI’S',
  item: 'SHIRT',
  fit: 'Slim',
  size: 'M',
  mrp: 1399,
};

const BarcodeStickerPreview = ({ settings, scale = 4 }) => {
  const { branding = {}, barcode = {} } = settings || {};
  const fonts = barcode.fonts || {};
  const f = useMemo(() => ({
    firm:  fonts.firm  ?? 8.5,
    code:  fonts.code  ?? 6,
    brand: fonts.brand ?? 7.5,
    item:  fonts.item  ?? 7,
    fit:   fonts.fit   ?? 6.5,
    size:  fonts.size  ?? 9,
    mrp:   fonts.mrp   ?? 9,
  }), [fonts]);

  const pt = (n) => `${n * (scale * 0.55)}pt`;
  const barHeight = (barcode.barcodeHeightMm ?? 6.5) * 3.7795 * scale * 0.5;

  return (
    <div
      style={{
        width: 38 * 3.7795 * scale,      // 38mm sticker
        background: '#fff',
        color: '#000',
        border: '1px solid #cbd5e1',
        borderRadius: 8,
        boxShadow: '0 12px 28px -10px rgba(0,0,0,0.18)',
        padding: 6 * scale * 0.4,
        display: 'flex',
        flexDirection: 'column',
        gap: scale * 0.3,
        fontFamily: 'Arial, Helvetica, sans-serif',
      }}
    >
      {barcode.showFirmName !== false && (
        <div style={{ textAlign: 'center', fontWeight: 800, fontSize: pt(f.firm), letterSpacing: 1, lineHeight: 1 }}>
          {(branding.firmName || 'M J COLLECTION').toUpperCase()}
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <Barcode
          value={SAMPLE.code}
          format="CODE128"
          height={Math.max(barHeight, 14)}
          width={1.2 * scale * 0.5}
          displayValue={false}
          margin={0}
        />
      </div>
      <div style={{ textAlign: 'center', fontFamily: 'Courier New, monospace', fontSize: pt(f.code), letterSpacing: 1, lineHeight: 1 }}>
        {SAMPLE.code}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: scale * 0.4, padding: `0 ${(barcode.belowSideInsetMm ?? 1) * 3.7795 * scale}px` }}>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'left' }}>
          <div style={{ fontWeight: 800, textTransform: 'uppercase', fontSize: pt(f.brand), letterSpacing: 0.2, lineHeight: 1.15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {SAMPLE.brand}
          </div>
          <div style={{ fontWeight: 700, textTransform: 'uppercase', fontSize: pt(f.item), lineHeight: 1.15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {SAMPLE.item}
          </div>
          <div style={{ fontWeight: 600, textTransform: 'uppercase', fontSize: pt(f.fit), letterSpacing: 0.2, lineHeight: 1.15, color: '#333' }}>
            {SAMPLE.fit}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'right', gap: scale * 0.2 }}>
          <div style={{ fontWeight: 800, fontSize: pt(f.size), lineHeight: 1 }}>{SAMPLE.size}</div>
          <div style={{ fontWeight: 800, fontSize: pt(f.mrp), lineHeight: 1 }}>₹{SAMPLE.mrp}</div>
        </div>
      </div>
    </div>
  );
};

export default BarcodeStickerPreview;
