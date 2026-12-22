// One print flow for every slip: preview, ask "Print?", then send it straight
// to the computer's default printer (desktop app). No printer dialog.
import JsBarcode from 'jsbarcode';
import { toast } from 'sonner';

let closeOpen = null;

export const previewAndPrint = (html, prepare) => {
  closeOpen?.();
  const before = document.activeElement;
  const box = document.createElement('div');
  box.setAttribute('data-testid', 'print-preview');
  box.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.65);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px';
  box.innerHTML = `
    <iframe title="Print preview" style="width:min(840px,96vw);height:80vh;background:#fff;border:0;border-radius:8px"></iframe>
    <div style="display:flex;align-items:center;gap:12px;background:#fff;color:#0f172a;padding:10px 16px;border-radius:8px;font-weight:700">
      <span>Print?</span>
      <button data-testid="print-yes" style="background:#2563eb;color:#fff;padding:8px 24px;border-radius:6px">Yes (Enter)</button>
      <button data-testid="print-no" style="border:1px solid #64748b;padding:8px 24px;border-radius:6px">No (Esc)</button>
    </div>`;
  document.body.appendChild(box);
  const frame = box.querySelector('iframe');
  const yes = box.querySelector('[data-testid=print-yes]');

  // The slip templates ask for a barcode library and call window.print()
  // themselves: give them the bundled library and take out their print calls.
  // A CSS selector must be looked up inside the preview, not in the app page.
  window.__JsBarcode = (target, ...rest) => JsBarcode(
    typeof target === 'string' ? frame.contentDocument.querySelector(target) : target, ...rest);
  const page = html
    .replace(/<script src="[^"]*jsbarcode[^"]*"><\/script>/gi, '<script>window.JsBarcode = window.parent.__JsBarcode;</script>')
    .replace(/window\.print\(\)/g, 'void 0');
  const doc = frame.contentDocument;
  doc.open(); doc.write(page); doc.close();
  prepare?.(doc);

  const onKey = (e) => {
    e.stopPropagation();
    if (e.key === 'Tab') return;
    e.preventDefault();
    if (e.repeat) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'Enter') (document.activeElement?.dataset.testid === 'print-no' ? close : print)();
  };
  function close() {
    window.removeEventListener('keydown', onKey, true);
    box.remove();
    closeOpen = null;
    before?.focus?.();
  }
  async function print() {
    if (!window.rsoln?.printHtml) { // web browser: only its own dialog is possible
      frame.contentWindow.focus(); frame.contentWindow.print(); close(); return;
    }
    const copy = doc.documentElement.cloneNode(true);
    copy.querySelectorAll('script, button').forEach((el) => el.remove());
    close();
    const error = await window.rsoln.printHtml(`<!DOCTYPE html>${copy.outerHTML}`);
    if (error) toast.error(`Could not print: ${error}. Check the default printer.`);
  }
  window.addEventListener('keydown', onKey, true);
  yes.onclick = print;
  box.querySelector('[data-testid=print-no]').onclick = close;
  closeOpen = close;
  setTimeout(() => yes.focus(), 100);
};
