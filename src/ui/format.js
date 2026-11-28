// Formatting numbers and populations for display, in the current language.
//
//   formatPopulation({ population: 8_520_000, populationYear: 2023 })
//     Arabic:  "السكان: ٨٫٥ مليون (٢٠٢٣)"
//     English: "Population: 8.5 million (2023)"

import { getLang, t } from '../i18n.js';

/** A number in the current language's digits (Arabic-Indic digits in Arabic). */
export function formatNumber(n, maxDecimals = 0) {
  const locale = getLang() === 'ar' ? 'ar-EG' : 'en-US';
  return new Intl.NumberFormat(locale, { maximumFractionDigits: maxDecimals }).format(n);
}

/** A year, without thousands separators ("٢٠٢٣" / "2023"). */
export function formatYear(y) {
  const locale = getLang() === 'ar' ? 'ar-EG' : 'en-US';
  return new Intl.NumberFormat(locale, { useGrouping: false }).format(y);
}

/** A rounded population: "٨٫٥ مليون", "٧٣ ألف", "٥ آلاف", "640". */
export function roundedPopulation(n) {
  const ar = getLang() === 'ar';
  if (n >= 1e6) {
    const v = n >= 1e7 ? Math.round(n / 1e6) : Math.round(n / 1e5) / 10;
    // Arabic: 3–10 takes the plural ("ملايين"), other numbers the singular
    const word = ar && Number.isInteger(v) && v >= 3 && v <= 10 ? t('millions') : t('million');
    return `${formatNumber(v, 1)} ${word}`;
  }
  if (n >= 1e3) {
    const v = n >= 1e5 ? Math.round(n / 1e4) * 10 : n >= 1e4 ? Math.round(n / 1e3) : Math.round(n / 100) / 10;
    if (!ar) return formatNumber(Math.round(v * 1000)); // "73,000"
    const word = Number.isInteger(v) && v >= 3 && v <= 10 ? t('thousands') : t('thousand');
    return `${formatNumber(v, 1)} ${word}`;
  }
  return formatNumber(Math.round(n / 10) * 10 || n);
}

/** The full population line for a place, or '' if it has no figure. */
export function formatPopulation({ population, populationYear, populationApprox }) {
  if (!population) return '';
  const approx = populationApprox ? `${t('approx')} ` : '';
  const year = populationYear ? ` (${formatYear(populationYear)})` : '';
  return `${t('population')}: ${approx}${roundedPopulation(population)}${year}`;
}

/** A duration in milliseconds as minutes:seconds ("٣:٠٧" / "3:07"), with hours if needed. */
export function formatDuration(ms) {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const two = (n) => formatNumber(n).padStart(2, formatNumber(0));
  const text = h ? `${formatNumber(h)}:${two(m)}:${two(sec)}` : `${formatNumber(m)}:${two(sec)}`;
  // Wrapped in "left-to-right isolate" marks, so in Arabic text the clock still reads ٣:٠٧
  return `\u2066${text}\u2069`;
}
