// All text shown on the site, in Arabic and English.
//
//   t('giveUp')              -> "استسلم / أظهر الإجابات" (Arabic) or "Give up / show answers"
//   t('foundCount', { n })   -> fills {n} in the text
//
// The language is remembered in localStorage. Arabic is the default.
// The toggle button is in src/ui/lang-toggle.js.

const STRINGS = {
  ar: {
    siteName: 'ألعاب جغرافيا العالم العربي',
    inputPlaceholder: 'اكتب اسماً…',
    citiesHint: 'للمدن ذات الأسماء المتكررة، اكتب اسم المدينة ثم فاصلة ثم اسم الدولة (مثال: الرياض، السعودية)',
    giveUp: 'استسلم / أظهر الإجابات',
    restart: 'ابدأ من جديد',
    backToMenu: 'القائمة',
    answers: 'الإجابات',
    byCountry: 'حسب الدولة',
    worldCities: 'مدن العالم',
    listComma: '، ',
    subdivisionBorders: 'حدود التقسيمات',
    loadFailed: 'تعذّر التحميل، تحقق من اتصالك وحاول مجدداً',
    citiesFound: 'المدن: {n}',
    already: '«{name}» موجودة في القائمة',
    notFound: 'ليست إجابة صحيحة',
    population: 'السكان',
    capital: 'العاصمة',
    seat: 'المركز',
    capitalOf: 'عاصمة {country}',
    revealed: 'لم تُعرف',
    complete: 'أحسنت! وجدت كل الإجابات',
    approx: 'حوالي',
    million: 'مليون',
    millions: 'ملايين',
    thousand: 'ألف',
    thousands: 'آلاف',
    games: {
      countries: 'الدول',
      subdivisions: 'التقسيمات الإدارية',
      capitals: 'العواصم',
      cities: 'المدن',
    },
    gameInfo: {
      countries: 'سمِّ دول الجامعة العربية الـ٢٢',
      subdivisions: 'سمِّ المحافظات والمناطق والولايات لدولة واحدة أو للعالم العربي كله',
      capitals: 'سمِّ عواصم الدول العربية الـ٢٢',
      cities: 'سمِّ أكبر عدد ممكن من المدن، بلا نهاية',
    },
    tagline: 'اختبر معلوماتك: اكتب الأسماء من الذاكرة وشاهدها تضيء على الكرة الأرضية',
    play: 'العب',
    chooseCountry: 'اختر دولة',
    wholeArabWorld: 'العالم العربي كله',
    countriesCount: '{n} دولة',
    capitalsCount: '{n} عاصمة',
    subdivisionsCount: '{n} تقسيماً',
    citiesCount: '{n} مدينة',
    back: 'رجوع',
    namesHint: 'للأسماء المتكررة، اكتب الاسم ثم فاصلة ثم اسم الدولة (مثال: العاصمة، الكويت)',
    resultFound: 'وجدت {n} من {total}',
    resultTime: 'في {time}',
    resultAll: 'وجدت كل الإجابات الـ{total} في {time}!',
    playAgain: 'العب مرة أخرى',
    otherGame: 'لعبة أخرى',
    progressSaved: 'يُحفظ تقدمك في هذا الجهاز',
    loading: 'جارٍ التحميل…',
    switchLang: 'English',
    switchLangLabel: 'Switch to English',
    adLabel: 'مساحة إعلانية',
    capitalStar: 'عاصمة',
    arabLeagueFlag: 'علم جامعة الدول العربية',
    footer: { about: 'عن الموقع', howToPlay: 'طريقة اللعب', privacy: 'سياسة الخصوصية', credits: 'المصادر والحقوق' },
    consentText: 'نستخدم ملفات تعريف الارتباط لعرض الإعلانات وقياس الزيارات. يمكنك القبول أو الرفض.',
    consentAccept: 'موافق',
    consentDecline: 'رفض',
    consentMore: 'التفاصيل',
    consentChange: 'تغيير إعدادات ملفات تعريف الارتباط',
    confirmRestart: 'ستُحذف الإجابات التي وجدتها ({n}). هل تريد البدء من جديد؟',
  },
  en: {
    siteName: 'Arab World Geography Games',
    inputPlaceholder: 'Type a name…',
    citiesHint: 'For cities with duplicate names, type the city name, then a comma, then the country name (e.g. Tripoli, Lebanon)',
    giveUp: 'Give up / show answers',
    restart: 'Restart',
    backToMenu: 'Menu',
    answers: 'Answers',
    byCountry: 'By country',
    worldCities: 'Cities of the world',
    listComma: ', ',
    subdivisionBorders: 'Subdivision borders',
    loadFailed: 'Could not load. Check your connection and try again.',
    citiesFound: 'Cities: {n}',
    already: '“{name}” is already on the list',
    notFound: 'Not a correct answer',
    population: 'Population',
    capital: 'Capital',
    seat: 'Seat',
    capitalOf: 'Capital of {country}',
    revealed: 'Missed',
    complete: 'Well done! You found them all',
    approx: 'about',
    million: 'million',
    millions: 'million',
    thousand: 'thousand',
    thousands: 'thousand',
    games: {
      countries: 'Countries',
      subdivisions: 'Subdivisions',
      capitals: 'Capitals',
      cities: 'Cities',
    },
    gameInfo: {
      countries: 'Name all 22 Arab League countries',
      subdivisions: 'Name the governorates, regions and provinces of one country or the whole Arab world',
      capitals: 'Name the 22 Arab capitals',
      cities: 'Name as many cities as you can, with no limit',
    },
    tagline: 'Test yourself: type names from memory and watch them light up on the globe',
    play: 'Play',
    chooseCountry: 'Choose a country',
    wholeArabWorld: 'The whole Arab world',
    countriesCount: '{n} countries',
    capitalsCount: '{n} capitals',
    subdivisionsCount: '{n} subdivisions',
    citiesCount: '{n} cities',
    back: 'Back',
    namesHint: 'For duplicate names, type the name, then a comma, then the country name (e.g. Capital, Kuwait)',
    resultFound: 'You found {n} of {total}',
    resultTime: 'in {time}',
    resultAll: 'You found all {total} in {time}!',
    playAgain: 'Play again',
    otherGame: 'Another game',
    progressSaved: 'Your progress is saved on this device',
    loading: 'Loading…',
    switchLang: 'العربية',
    switchLangLabel: 'التبديل إلى العربية',
    adLabel: 'Advertisement',
    capitalStar: 'Capital',
    arabLeagueFlag: 'Flag of the Arab League',
    footer: { about: 'About', howToPlay: 'How to play', privacy: 'Privacy policy', credits: 'Credits' },
    consentText: 'We use cookies to show ads and measure visits. You can accept or decline.',
    consentAccept: 'Accept',
    consentDecline: 'Decline',
    consentMore: 'Details',
    consentChange: 'Change cookie settings',
    confirmRestart: 'This deletes the {n} answers you have found. Start again?',
  },
};

const STORAGE_KEY = 'lang';

/** The current language: 'ar' (default) or 'en'. */
let memoryLang = null;
export function getLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'ar' || saved === 'en') return saved;
  } catch { /* private browsing: fall back to the in-memory choice, then Arabic */ }
  return memoryLang || 'ar';
}

const listeners = new Set();

/** Switch language: remembered, applied to <html>, and announced to onLangChange listeners. */
export function setLang(lang) {
  try { localStorage.setItem(STORAGE_KEY, lang); } catch { /* ignore */ }
  memoryLang = lang; // in case localStorage is blocked (private browsing)
  applyLang();
  for (const fn of listeners) fn(lang);
}

/** Run fn(lang) whenever the language changes. Returns a function that stops listening. */
export function onLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Set <html lang> and dir (rtl for Arabic) to match the current language. */
export function applyLang() {
  const lang = getLang();
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}

/** Look up a text by key ("games.cities" for nested ones), filling in {placeholders}. */
export function t(key, values = {}) {
  const dict = STRINGS[getLang()];
  const text = key.split('.').reduce((o, k) => o?.[k], dict) ?? key;
  return String(text).replace(/\{(\w+)\}/g, (_, k) => values[k] ?? '');
}

/** The display name of a place in the current language. */
export const nameOf = (place) => (getLang() === 'ar' ? place.ar || place.en : place.en || place.ar);
