// WhatsApp helpers — used by CustomerDataTab + Customer Groups modal.
// All flows use the public wa.me URL scheme (free, no API key). The browser
// opens one tab per recipient with the message pre-filled — the user just
// presses Send in WhatsApp Web.
import { getSettings } from './settings';

// Compose a personalised marketing/thank-you message for a single customer.
// Falls back to a sensible default when the template hasn't been customised
// in Settings → WhatsApp.
export const composeMessage = (customer, customTemplate) => {
  const s = getSettings();
  const tpl = (customTemplate
    || s.whatsapp?.thankYouTemplate
    || `Namaste {customer_name},\n\nThank you for being a valued customer of {firm_name}!\n\n— {firm_name}`
  ).trim();
  const repl = {
    '{customer_name}': customer?.name || 'Sir/Madam',
    '{firm_name}': s.branding?.firmName || 'M. J. COLLECTION',
    '{phone}': customer?.phone || '',
    '{points_total}': String(Math.round(customer?.loyalty_points || 0)),
    '{loyalty_block}': (customer?.loyalty_points && customer.loyalty_points > 0)
      ? `Your loyalty balance: ${Math.round(customer.loyalty_points)} pts 💚`
      : '',
    '{bill_no}': '',
    '{total}': '',
    '{date}': new Date().toLocaleDateString('en-IN'),
    '{points_earned}': '',
  };
  let out = tpl;
  Object.entries(repl).forEach(([k, v]) => { out = out.split(k).join(String(v ?? '')); });
  return out;
};

// Normalise "+91 9876 543210" → "919876543210" (digits only, country code preserved).
const normalisePhone = (p) => {
  const digits = String(p || '').replace(/\D/g, '');
  if (!digits) return '';
  // Add default India country code when it looks like a local 10-digit number.
  if (digits.length === 10) return `91${digits}`;
  return digits;
};

// Open one wa.me tab per recipient. Each tab is pre-filled with that
// recipient's personalised message; the shopkeeper just presses Send.
// The browser may block multiple consecutive popups — a 250 ms stagger
// keeps Chrome / Edge happy.
export const sendWhatsAppToOne = (customer, customTemplate) => {
  const ph = normalisePhone(customer?.phone);
  if (!ph) return false;
  const msg = composeMessage(customer, customTemplate);
  const url = `https://wa.me/${ph}?text=${encodeURIComponent(msg)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
  return true;
};

export const sendWhatsAppBulk = async (customers, customTemplate, onProgress) => {
  let opened = 0;
  for (let i = 0; i < customers.length; i++) {
    const ok = sendWhatsAppToOne(customers[i], customTemplate);
    if (ok) opened += 1;
    onProgress && onProgress(i + 1, customers.length);
    // Small delay so the browser doesn't squash multiple window.open calls.
    await new Promise(r => setTimeout(r, 280));
  }
  return opened;
};
