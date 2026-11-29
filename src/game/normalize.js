// Turning a typed answer (or a stored name) into a simple "key" for comparison, so that
// the many ways people write the same name all match.
//
//   normalize('أبو ظَبْي')   === normalize('ابوظبي')   === normalize('Abu Dhabi')? no:
//   Arabic and English keys are different, but every name is stored in both languages,
//   so typing either one finds the place.
//
// Arabic rules (from the project spec, plus two agreed extras):
//   - remove tashkeel (diacritics) and tatweel (ـ)
//   - أ إ آ ٱ → ا,  ة → ه,  ى → ي,  ؤ → و,  ئ → ي
//   - ignore "ال" at the start of each word, spaces, hyphens and punctuation
//   - extra: ظ and ض count as the same letter; a standalone ء is ignored
// English (Latin) rules:
//   - lower case, accents removed (é → e), apostrophes and ʿ ʾ removed
//   - ignore "al-", "el-", "ad-", "as-", "ash-", "at-", "az-", "ar-", "an-", "ad-"... and "the"
//     at the start of each word, spaces, hyphens and punctuation

const TASHKEEL = /[ؐ-ًؚ-ٰٟۖ-ۭ]/g; // harakat, shadda, sukun, small marks
const TATWEEL = /ـ/g;

/** Words that only say what kind of place it is, so they may be left out. */
export const GENERIC_WORDS = {
  ar: ['محافظة', 'ولاية', 'منطقة', 'شعبية', 'بلدية', 'إمارة', 'اقليم', 'إقليم', 'جهة', 'مقاطعة', 'لواء', 'قضاء', 'مدينة', 'مديرية', 'عمالة'],
  en: ['governorate', 'province', 'district', 'region', 'emirate', 'municipality', 'state', 'area', 'wilaya', 'wilayah', 'prefecture', 'department', 'city', 'of'],
};

/** Arabic letters that are written in several ways → one form. */
function unifyArabicLetters(s) {
  return s
    .replace(TASHKEEL, '')
    .replace(TATWEEL, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ء/g, '')
    .replace(/ظ/g, 'ض')
    .replace(/[کك]/g, 'ك') // Persian kaf
    .replace(/[یي]/g, 'ي') // Persian yeh
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)); // Arabic-Indic digits
}

/** Split text into lower-case words, with Latin accents and apostrophes removed. */
function words(s) {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')        // accents (é → e)
    .replace(/['’‘`´ʿʾʻʼ]/g, '')             // apostrophes and ayn/hamza marks
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)               // spaces, hyphens, commas, dots, brackets...
    .filter(Boolean);
}

const GENERIC_AR = new Set(GENERIC_WORDS.ar.map(unifyArabicLetters));
const GENERIC_EN = new Set(GENERIC_WORDS.en);

const ARABIC_ARTICLE = /^ال(?=..)/;          // "ال" at the start of a word (if 2+ letters follow)
const LATIN_ARTICLE = /^(al|el|ad|adh|as|ash|at|ath|az|ar|an|ed|es|et|ez|er|en)$/;

/**
 * The comparison key for a name. Two names match when their keys are equal.
 * @param {string} text
 * @param {object} [options]
 * @param {boolean} [options.dropGenericWords]  also leave out words like "محافظة" / "Governorate"
 */
export function normalize(text, { dropGenericWords = false } = {}) {
  const genericAr = dropGenericWords ? GENERIC_AR : null;
  const genericEn = dropGenericWords ? GENERIC_EN : null;
  const parts = [];
  const ws = words(unifyArabicLetters(String(text)));
  ws.forEach((w, i) => {
    if (/\p{Script=Arabic}/u.test(w)) {
      const bare = w.replace(ARABIC_ARTICLE, '');
      if (genericAr?.has(bare)) return; // "المنطقة الشرقية" → "شرقيه"
      parts.push(bare);
    } else {
      // "al-Quds", "el Qahira", "the Comoros": drop the article word
      if (LATIN_ARTICLE.test(w) && i < ws.length - 1) return;
      if (w === 'the') return;
      if (genericEn?.has(w)) return;
      // "Alquds", "AlRiyadh" written as one word
      parts.push(w.length > 5 && /^al(?![aeiou])/.test(w) ? w.slice(2) : w);
    }
  });
  return parts.join('');
}

/**
 * Split "city, country" input. Accepts the Arabic comma (،) and the Latin comma (,).
 * Returns { name, qualifier } or { name } when there is no comma.
 */
export function splitQualifier(text) {
  const m = String(text).match(/^(.*?)[,،](.*)$/);
  if (!m) return { name: text.trim() };
  return { name: m[1].trim(), qualifier: m[2].trim() };
}
