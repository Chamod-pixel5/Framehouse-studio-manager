// Everything that comes from a browser passes through here before it is stored.
const text = s => String(s).replace(/</g, '‹').replace(/>/g, '›').replace(/"/g, '”');
const url = s => {
  if (/^[\w-]+(\.[\w-]+)+(\/[^\s"'<>]*)?$/.test(s)) s = 'https://' + s;
  return /^https?:\/\/[^\s"'<>]+$/i.test(s) ? s : '';
};
const image = s => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : '';
const NUMBERS = new Set(['id', 'pkg', 'bid', 'price', 'dep', 'amt', 'fee', 'stage', 'staff', 'mins', 'goal', 'seq']);

export function clean(value, key = '') {
  if (Array.isArray(value)) return value.map(v => clean(v));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([k]) => k !== '__proto__').map(([k, v]) => [text(k), clean(v, k)]));
  }
  // state.studio is an object, booking.staff is a number
  if (NUMBERS.has(key)) return Number(value) || 0;
  if (typeof value !== 'string') return value;
  if (key === 'img') return image(value);
  if (key === 'link' || key === 'site') return url(value.trim());
  if (key === 'date') return /^\d{4}-\d\d-\d\d$/.test(value) ? value : '';
  if (key === 'start') return /^\d\d:\d\d$/.test(value) ? value : '10:00';
  if (key === 'currency') return text(value).slice(0, 5);
  return text(value);
}

export const phone = s => String(s || '').replace(/[^\d+]/g, '').replace(/^\+94/, '0');
export const validPhone = s => /^0\d{9}$|^\+\d{8,15}$/.test(s);
export const validDate = s => /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s));
