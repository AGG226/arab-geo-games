// Account names. Used both in the browser and on the server (server/api.js).
//
// Two names are "the same" when their keys are equal, so "Areeb", "areeb" and "A_reeb"
// cannot be three different accounts.

/** The comparison key of a name ('' when nothing usable is left). */
export function nameKey(name) {
  return String(name)
    .normalize('NFKD')
    .replace(/[̀-ͯؐ-ًؚ-ٰٟـ]/g, '') // accents, harakat, tatweel
    .toLowerCase()
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/[ىی]/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ک/g, 'ك')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\s._-]+/g, '');
}

/** Tidy what was typed: trimmed, single spaces. */
export const cleanName = (name) => String(name ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ');

/** Why a name cannot be used: 'length' | 'letters' | 'mixed', or null when it is fine. */
export function nameProblem(name) {
  const clean = cleanName(name);
  const key = nameKey(clean);
  if ([...clean].length > 20 || key.length < 3) return 'length';
  if (!/^[a-z0-9ء-ي]+$/.test(key)) return 'letters'; // letters, digits, space . _ -
  if (/[a-z]/.test(key) && /[ء-ي]/.test(key)) return 'mixed'; // no look-alike mixtures
  return null;
}

/** The master account's name. Nobody can sign up with it: it is made on the setup page. */
export const MASTER_NAME = 'Areeb';

/** Names that might be mistaken for the site itself. */
const RESERVED = [MASTER_NAME, 'admin', 'administrator', 'master', 'moderator', 'support', 'owner', 'system',
  'arabgeogames', 'ادمن', 'المدير', 'مدير', 'الدعم'].map(nameKey);
export const isReserved = (name) => RESERVED.includes(nameKey(name));
