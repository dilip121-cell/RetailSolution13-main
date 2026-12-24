// Offline Hindu panchang for Pune: Amanta months (as used in Maharashtra),
// Lahiri ayanamsa. Positions come from the astronomy-engine library.
import { Body, Observer, SearchRiseSet, SearchMoonPhase, MoonPhase, SunPosition } from 'astronomy-engine';

export const MONTHS = ['Chaitra', 'Vaishakh', 'Jyeshtha', 'Ashadha', 'Shravan', 'Bhadrapada', 'Ashwin', 'Kartik', 'Margashirsha', 'Paush', 'Magha', 'Phalguna'];
const TITHI = ['Pratipada', 'Dwitiya', 'Tritiya', 'Chaturthi', 'Panchami', 'Shashthi', 'Saptami', 'Ashtami', 'Navami', 'Dashami', 'Ekadashi', 'Dwadashi', 'Trayodashi', 'Chaturdashi'];
const observer = new Observer(18.52, 73.86, 560);
const IST = 5.5 * 3600e3;
const DAY = 86400e3;

export const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (day, n) => iso(Date.parse(`${day}T00:00:00Z`) + n * DAY);
const midnight = (day) => Date.parse(`${day}T00:00:00Z`) - IST; // IST midnight as UTC ms
const clock = (day, hour) => new Date(midnight(day) + hour * 3600e3);

const sunrises = new Map();
const sunrise = (day) => {
  if (!sunrises.has(day)) {
    const found = SearchRiseSet(Body.Sun, observer, 1, new Date(midnight(day)), 1);
    sunrises.set(day, found ? found.date : clock(day, 6.5));
  }
  return sunrises.get(day);
};
// hour: null = sunrise, otherwise IST clock hour
const moment = (day, hour) => (hour === null ? sunrise(day) : clock(day, hour));
export const tithiAt = (date) => Math.floor(MoonPhase(date) / 12) % 30; // 0..29

const siderealSun = (date) => {
  const years = (date.getTime() - Date.UTC(2000, 0, 1)) / (365.2425 * DAY);
  return (SunPosition(date).elon - (23.853 + 0.013969 * years) + 360) % 360;
};

const moons = []; // cache of lunar months: { from, to, month, adhik }
const newMoonAfter = (date) => SearchMoonPhase(0, date, 40).date;
export const lunarMonth = (date) => {
  const t = date.getTime();
  let m = moons.find((x) => t >= x.from && t < x.to);
  if (!m) {
    let from = newMoonAfter(new Date(t - 31 * DAY));
    let to = newMoonAfter(new Date(from.getTime() + DAY));
    while (to.getTime() <= t) { from = to; to = newMoonAfter(new Date(from.getTime() + DAY)); }
    const sign = Math.floor(siderealSun(from) / 30);
    m = { from: from.getTime(), to: to.getTime(), month: (sign + 1) % 12, adhik: sign === Math.floor(siderealSun(to) / 30) };
    moons.push(m);
  }
  return m;
};

export const tithiName = (t) => {
  if (t === 14) return 'Purnima';
  if (t === 29) return 'Amavasya';
  return `${t < 15 ? 'Shukla' : 'Krishna'} ${TITHI[t % 15]}`;
};

export const panchang = (day) => {
  const at = sunrise(day);
  const tithi = tithiAt(at);
  const m = lunarMonth(at);
  return { tithi, month: m.month, adhik: m.adhik, label: `${m.adhik ? 'Adhik ' : ''}${MONTHS[m.month]} ${tithiName(tithi)}` };
};

// Is `day` the day for this month + tithi, judged at the given hour?
export const isTithiDay = (day, month, tithi, hour = null) => {
  const at = (d) => tithiAt(moment(d, hour));
  const now = at(day);
  let hit = null;
  if (now === tithi && at(addDays(day, -1)) !== tithi) hit = moment(day, hour);
  // the tithi can begin and end between two such moments: keep the earlier day
  else if (now === (tithi + 29) % 30 && at(addDays(day, 1)) === (tithi + 1) % 30) hit = new Date(moment(day, hour).getTime() + 12 * 3600e3);
  if (!hit) return false;
  const m = lunarMonth(hit);
  return !m.adhik && m.month === month;
};

// [name, month, tithi (0 = Shukla Pratipada), hour IST or null for sunrise]
const S = (n) => n - 1;
const K = (n) => 14 + n;
const FESTIVALS = [
  ['Gudi Padwa', 0, S(1), null], ['Ram Navami', 0, S(9), 12.5], ['Hanuman Jayanti', 0, 14, null],
  ['Akshaya Tritiya', 1, S(3), 9], ['Vat Purnima', 2, 14, 12], ['Ashadhi Ekadashi', 3, S(11), null], ['Guru Purnima', 3, 14, 9],
  ['Nag Panchami', 4, S(5), null], ['Raksha Bandhan', 4, 14, 13], ['Janmashtami', 4, K(8), 24], ['Ganesh Chaturthi', 5, S(4), 12.5],
  ['Anant Chaturdashi', 5, S(14), null], ['Ghatasthapana (Navratri)', 6, S(1), null], ['Dussehra', 6, S(10), 14.5], ['Kojagiri Purnima', 6, 14, 24],
  ['Dhanteras', 6, K(13), 18.75], ['Narak Chaturdashi', 6, K(14), 5], ['Lakshmi Puja (Diwali)', 6, 29, 18.75],
  ['Diwali Padwa', 7, S(1), null], ['Bhau Beej', 7, S(2), 14], ['Kartiki Ekadashi', 7, S(11), null], ['Tripuri Purnima', 7, 14, 18.75], ['Datta Jayanti', 8, 14, 18.75],
  // communities
  ['Cheti Chand (Jhulelal Jayanti)', 0, S(2), 12], ['Mahavir Jayanti', 0, S(13), null], ['Parshuram Jayanti', 1, S(3), 18],
  ['Basava Jayanti', 1, S(3), null], ['Buddha Purnima', 1, 14, null], ['Shani Jayanti', 1, 29, 12],
  ['Maharana Pratap Jayanti', 2, S(3), null], ['Maheshwari (Mahesh) Navami', 2, S(9), null],
  ['Agrasen Jayanti', 6, S(1), null], ['Maharshi Valmiki Jayanti', 6, 14, null], ['Jalaram Jayanti', 7, S(7), null],
  ['Sant Namdev Jayanti', 7, S(11), null], ['Guru Nanak Jayanti', 7, 14, null], ['Gajanan Maharaj Prakat Din', 10, K(7), null],
  ['Sant Ravidas Jayanti', 10, 14, null], ['Vishwakarma Jayanti (Magha)', 10, S(13), null],
  ['Vasant Panchami', 10, S(5), 9], ['Maha Shivratri', 10, K(14), 24], ['Holi (Holika Dahan)', 11, 14, 18.75],
];
const FIXED = { '01-03': 'Savitribai Phule Jayanti', '02-23': 'Sant Gadge Baba Jayanti', '04-11': 'Mahatma Phule Jayanti', '05-31': 'Ahilyadevi Holkar Jayanti', '06-26': 'Shahu Maharaj Jayanti', '08-01': 'Annabhau Sathe Jayanti', '09-17': 'Vishwakarma Puja', '01-26': 'Republic Day', '02-19': 'Shivaji Maharaj Jayanti', '04-14': 'Ambedkar Jayanti', '05-01': 'Maharashtra Day', '08-15': 'Independence Day', '10-02': 'Gandhi Jayanti', '12-25': 'Christmas' };

// Islamic months, worked out from when the new crescent can be seen from
// India after sunset. The announced date can differ by a day.
const ISLAMIC = {
  0: { 1: 'Islamic New Year', 10: 'Muharram (Ashura)' }, 2: { 12: 'Eid-e-Milad' }, 6: { 27: 'Shab-e-Meraj' },
  7: { 15: 'Shab-e-Barat' }, 8: { 1: 'Ramzan begins', 27: 'Shab-e-Qadr' }, 9: { 1: 'Ramzan Eid (Eid-ul-Fitr)' }, 11: { 10: 'Bakrid (Eid-ul-Adha)' },
};
const RAMZAN_2025 = Date.UTC(2025, 1, 28); // new moon before 1 Ramzan 1446
const crescents = new Map();
const firstOfMonth = (newMoon) => { // first day of the month that follows this new moon
  const key = iso(newMoon.getTime() + IST);
  if (!crescents.has(key)) {
    let evening = key;
    for (let n = 0; n < 4; n += 1, evening = addDays(evening, 1)) {
      const set = SearchRiseSet(Body.Sun, observer, -1, new Date(midnight(evening) + 12 * 3600e3), 1).date;
      const age = (set.getTime() - newMoon.getTime()) / 3600e3;
      if (age > 0 && MoonPhase(set) >= 10 && age >= 17) break;
    }
    crescents.set(key, addDays(evening, 1));
  }
  return crescents.get(key);
};
export const islamic = (day) => {
  let moon = newMoonAfter(new Date(midnight(day) - 33 * DAY));
  for (;;) {
    const next = newMoonAfter(new Date(moon.getTime() + DAY));
    if (firstOfMonth(next) > day) break;
    moon = next;
  }
  const count = Math.round((moon.getTime() - RAMZAN_2025) / (29.530589 * DAY));
  return { month: (((8 + count) % 12) + 12) % 12, date: Math.round((Date.parse(day) - Date.parse(firstOfMonth(moon))) / DAY) + 1 };
};

// Easter Sunday (Gregorian)
const easter = (y) => {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${y}-0${Math.floor(n / 31)}-${String((n % 31) + 1).padStart(2, '0')}`;
};

export const festivals = (day) => {
  const list = [];
  if (FIXED[day.slice(5)]) list.push(FIXED[day.slice(5)]);
  // Makar Sankranti: the sun enters Makara before this day's sunset
  if (day.slice(5, 7) === '01' && siderealSun(clock(day, 18)) >= 270 && siderealSun(clock(addDays(day, -1), 18)) < 270) list.push('Makar Sankranti');
  const month = lunarMonth(sunrise(day)).month;
  FESTIVALS.forEach(([name, m, t, hour]) => {
    const gap = Math.abs(m - month);
    if ((gap <= 1 || gap === 11) && isTithiDay(day, m, t, hour)) list.push(name);
  });
  const hijri = islamic(day);
  const muslim = ISLAMIC[hijri.month]?.[hijri.date];
  if (muslim) list.push(muslim);
  const sunday = easter(Number(day.slice(0, 4)));
  if (day === sunday) list.push('Easter');
  if (day === addDays(sunday, -2)) list.push('Good Friday');
  // Parsi New Year (Shahenshahi) repeats every 365 days
  if ((Date.parse(day) - Date.parse('2025-08-15')) % (365 * DAY) === 0) list.push('Parsi New Year');
  return list;
};
