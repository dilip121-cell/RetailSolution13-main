// What needs attention now: birthdays, supplier payments due and reminders.
import axios from 'axios';

export const ALERT_DEFAULTS = {
  sound: true,
  birthday: { on: true, days: 2, snooze: 60 },
  payment: { on: true, days: 2, snooze: 240, credit: 30 },
  reminder: { on: true, snooze: 60 },
};
export const alertSettings = (saved) => Object.fromEntries(Object.entries(ALERT_DEFAULTS)
  .map(([k, v]) => [k, typeof v === 'object' ? { ...v, ...saved?.[k] } : saved?.[k] ?? v]));

export const todayIST = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const plus = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
const show = (d) => d.split('-').reverse().join('-');
const get = async (api, path) => (await axios.get(`${api}/${path}`)).data || [];

async function birthdays(api, { days }) {
  const [people, p] = await Promise.all([get(api, 'customers'), import('./panchang')]);
  const today = todayIST();
  const list = [];
  people.filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.birthdate || '') && c.birthdate < today).forEach((c) => {
    const born = p.panchang(c.birthdate);
    for (let n = 0; n <= days; n += 1) {
      const day = plus(today, n);
      const kinds = [];
      if (c.birthdate.slice(5) === day.slice(5)) kinds.push('Birthday');
      if (p.isTithiDay(day, born.month, born.tithi)) kinds.push('Tithi birthday');
      if (kinds.length) list.push({ when: day, title: c.name, note: `${kinds.join(' + ')} on ${show(day)}${c.phone ? ` · ${c.phone}` : ''}` });
    }
  });
  return list;
}

// Payments and returns settle the oldest bills first; what is left falls due
// `credit` days after the bill date.
async function payments(api, { days, credit }) {
  const [buy, coBuy, paid, grs, own, coGrs, coOwn] = await Promise.all(
    ['purchases', 'co-purchases', 'payments', 'grs', 'standalone-grs', 'co-grs', 'standalone-co-grs'].map((x) => get(api, x)),
  );
  const limit = plus(todayIST(), days);
  const list = [];
  const account = (purchases, returns, mine, isCo) => {
    const value = (r) => (isCo ? Number(r.final_amount || 0) - Number(r.discount || 0) : Number(r.net || 0));
    const settled = {};
    const add = (name, n) => { settled[name] = (settled[name] || 0) + n; };
    const [saved, legacy] = returns;
    const mirrored = new Set(saved.map((g) => g.pushed_to_id).filter(Boolean));
    [...saved, ...legacy.filter((g) => !mirrored.has(g.id))].forEach((g) => add(g.supplier, value(g)));
    mine.forEach((p) => add(p.supplier, Number(p.amount || 0)));
    const dateOf = (p) => String((isCo ? p.date : p.invoice_date) || p.created_at || '').slice(0, 10);
    const due = {};
    [...purchases].sort((a, b) => dateOf(a).localeCompare(dateOf(b))).forEach((bill) => {
      const used = Math.min(settled[bill.supplier] || 0, value(bill));
      settled[bill.supplier] = (settled[bill.supplier] || 0) - used;
      const left = value(bill) - used;
      const when = dateOf(bill) ? plus(dateOf(bill), credit) : '';
      if (left < 1 || !when || when > limit) return;
      const d = (due[bill.supplier] = due[bill.supplier] || { amount: 0, when, bills: 0 });
      d.amount += left; d.bills += 1;
    });
    Object.entries(due).forEach(([name, d]) => list.push({
      when: d.when, title: `${name}${isCo ? ' (CO)' : ''} · ₹${Math.round(d.amount).toLocaleString('en-IN')}`,
      note: `${d.bills} bill(s), oldest due ${show(d.when)}`,
    }));
  };
  account(buy, [own, grs], paid.filter((p) => p.type !== 'co_payment'), false);
  account(coBuy, [coOwn, coGrs], paid.filter((p) => p.type === 'co_payment'), true);
  return list;
}

async function reminders(api) {
  const today = todayIST();
  return (await get(api, 'reminders'))
    .filter((r) => !r.is_done && r.due_date && today >= plus(r.due_date, -Number(r.lead_time_days || 0)))
    .map((r) => ({ when: r.due_date, title: r.title, note: `${r.due_date < today ? 'Overdue since' : 'Due'} ${show(r.due_date)}` }));
}

export const SOURCES = {
  birthday: { label: '🎂 Customer birthdays', load: birthdays },
  payment: { label: '₹ Supplier payments due', load: payments },
  reminder: { label: '⏰ Reminders', load: reminders },
};
