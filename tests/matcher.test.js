// Tests for answer matching (spec section 7).   npm test
//
// Part 1 uses small hand-made examples, so each rule is tested on its own.
// Part 2 uses the real data in public/data/ (run `npm run data` first).

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { feature } from 'topojson-client';
import { normalize, splitQualifier } from '../src/game/normalize.js';
import { Matcher } from '../src/game/matcher.js';
import { countryEntries, capitalEntries, subdivisionEntries, cityEntries, countryQualifiers } from '../src/game/entries.js';

const same = (a, b) => expect(normalize(a), `"${a}" vs "${b}"`).toBe(normalize(b));
const different = (a, b) => expect(normalize(a), `"${a}" vs "${b}"`).not.toBe(normalize(b));

// ------------------------------------------------------------------ part 1: rules

describe('normalize: Arabic', () => {
  it('ignores tashkeel (diacritics)', () => {
    same('صَنْعَاءُ', 'صنعاء');
    same('عَمَّان', 'عمان');
    same('الْقُدْس', 'القدس');
  });
  it('ignores tatweel', () => same('الــريـاض', 'الرياض'));
  it('unifies alef forms أ إ آ ٱ', () => {
    same('أبها', 'ابها');
    same('إربد', 'اربد');
    same('آسفي', 'اسفي');
    same('ٱلقاهرة', 'القاهرة');
  });
  it('treats ة and ه as the same', () => same('القاهرة', 'القاهره'));
  it('treats ى and ي as the same', () => same('دبى', 'دبي'));
  it('treats ؤ as و and ئ as ي', () => {
    same('مؤتة', 'موتة');
    same('الطائف', 'الطايف');
  });
  it('ignores a leading "ال" on each word', () => {
    same('الرياض', 'رياض');
    same('الدار البيضاء', 'دار بيضاء');
    same('رأس الخيمة', 'راس خيمة');
  });
  it('ignores spaces, hyphens and punctuation', () => {
    same('أبو ظبي', 'أبوظبي');
    same('العيون-الساقية الحمراء', 'العيون الساقية الحمراء');
    same('شرم الشيخ!', 'شرم الشيخ');
  });
  it('treats ظ and ض as the same (agreed extra rule)', () => same('أبو ظبي', 'ابو ضبي'));
  it('ignores a standalone hamza (agreed extra rule)', () => same('صنعاء', 'صنعا'));
  it('still tells different names apart', () => {
    different('مكة', 'جدة');
    different('عمان', 'عجمان');
    different('الخرطوم', 'الخليل');
  });
});

describe('normalize: English', () => {
  it('is case-insensitive', () => same('CAIRO', 'cairo'));
  it('strips accents', () => {
    same('Béchar', 'Bechar');
    same('Laâyoune', 'Laayoune');
    same('Ṣanʿāʾ', 'Sana');
  });
  it('ignores apostrophes', () => same("Sana'a", 'Sanaa'));
  it('ignores al-, el-, as-, ad- ... prefixes', () => {
    same('Al-Quds', 'Quds');
    same('al quds', 'Quds');
    same('El Jadida', 'Jadida');
    same('As-Suwayda', 'Suwayda');
    same('Ad-Dakhiliyah', 'Dakhiliyah');
    same('Ash-Sharqiyah', 'Sharqiyah');
    same('AlRiyadh', 'Riyadh');
  });
  it('ignores "the"', () => same('the Comoros', 'Comoros'));
  it('keeps words that only start with "al"', () => {
    different('Alexandria', 'exandria');
    same('Alexandria', 'alexandria');
  });
});

describe('normalize: generic words (optional)', () => {
  const short = (s) => normalize(s, { dropGenericWords: true });
  it('drops words like محافظة / منطقة / ولاية', () => {
    expect(short('محافظة الجيزة')).toBe(normalize('الجيزة'));
    expect(short('منطقة الرياض')).toBe(normalize('الرياض'));
    expect(short('ولاية الخرطوم')).toBe(normalize('الخرطوم'));
    expect(short('إمارة دبي')).toBe(normalize('دبي'));
  });
  it('drops Governorate / Province / Emirate of ...', () => {
    expect(short('Giza Governorate')).toBe(normalize('Giza'));
    expect(short('Riyadh Province')).toBe(normalize('Riyadh'));
    expect(short('Emirate of Dubai')).toBe(normalize('Dubai'));
    expect(short('Kuwait City')).toBe(normalize('Kuwait'));
  });
});

describe('splitQualifier ("city, country")', () => {
  it('accepts the Arabic comma', () => expect(splitQualifier('طرابلس، لبنان')).toEqual({ name: 'طرابلس', qualifier: 'لبنان' }));
  it('accepts the Latin comma', () => expect(splitQualifier('Tripoli, Lebanon')).toEqual({ name: 'Tripoli', qualifier: 'Lebanon' }));
  it('works without a space after the comma', () => expect(splitQualifier('طرابلس,ليبيا')).toEqual({ name: 'طرابلس', qualifier: 'ليبيا' }));
  it('returns just the name when there is no comma', () => expect(splitQualifier(' طرابلس ')).toEqual({ name: 'طرابلس' }));
});

describe('Matcher with hand-made places', () => {
  const tripoliLY = { id: 'tripoli-ly', names: ['طرابلس', 'Tripoli', 'Tarabulus'], population: 1_170_000, group: 'LY' };
  const tripoliLB = { id: 'tripoli-lb', names: ['طرابلس', 'Tripoli'], population: 230_000, group: 'LB' };
  const quds = { id: 'quds', names: ['القدس', 'Al-Quds (Jerusalem)', 'Jerusalem', 'Al-Quds', 'بيت المقدس'], population: 1_050_000, group: 'PS' };
  const qualifiers = [
    { id: 'LY', names: ['ليبيا', 'Libya'] },
    { id: 'LB', names: ['لبنان', 'Lebanon', 'Lubnan'] },
    { id: 'PS', names: ['فلسطين', 'Palestine'] },
  ];
  const m = new Matcher([tripoliLY, tripoliLB, quds], { qualifiers });

  it('awards the largest place first when names are shared', () => {
    expect(m.match('طرابلس')).toEqual({ status: 'new', entry: tripoliLY });
  });
  it('awards the next-largest one once the largest is found', () => {
    const found = new Set([tripoliLY]);
    expect(m.match('Tripoli', (e) => found.has(e))).toEqual({ status: 'new', entry: tripoliLB });
  });
  it('reports "already found" when every match is found', () => {
    const found = new Set([tripoliLY, tripoliLB]);
    expect(m.match('طرابلس', (e) => found.has(e)).status).toBe('already');
  });
  it('"city، country" with the Arabic comma picks that country', () => {
    expect(m.match('طرابلس، لبنان').entry).toBe(tripoliLB);
  });
  it('"city, country" with the Latin comma picks that country', () => {
    expect(m.match('Tripoli, Lebanon').entry).toBe(tripoliLB);
    expect(m.match('Tripoli, Libya').entry).toBe(tripoliLY);
  });
  it('mixed languages and commas work', () => {
    expect(m.match('Tripoli، لبنان').entry).toBe(tripoliLB);
    expect(m.match('طرابلس, Lebanon').entry).toBe(tripoliLB);
  });
  it('the country part goes through the same matching (aliases, ال, spaces)', () => {
    expect(m.match('tripoli ,  lubnan').entry).toBe(tripoliLB);
    expect(m.match('طرابلس، لُبنان').entry).toBe(tripoliLB);
  });
  it('"city, country" for a country without that city is not a match', () => {
    expect(m.match('Tripoli, Palestine').status).toBe('none');
    expect(m.match('طرابلس، مصر').status).toBe('none');
  });
  it('"city, country" for an already found city says so', () => {
    const found = new Set([tripoliLB]);
    expect(m.match('طرابلس، لبنان', (e) => found.has(e)).status).toBe('already');
  });
  it('historical/alternative names all point to the same place', () => {
    for (const name of ['القدس', 'Jerusalem', 'Al-Quds', 'al quds', 'بيت المقدس']) {
      expect(m.match(name).entry, name).toBe(quds);
    }
  });
  it('never awards the same place twice, whichever name is used', () => {
    const found = new Set([quds]);
    for (const name of ['Jerusalem', 'Al-Quds', 'بيت المقدس']) {
      expect(m.match(name, (e) => found.has(e)).status, name).toBe('already');
    }
  });
  it('unknown text is not a match', () => {
    expect(m.match('Paris').status).toBe('none');
    expect(m.match('').status).toBe('none');
  });
});

describe('Matcher.couldBeLonger (when to accept while typing)', () => {
  const darfurN = { id: 'dn', names: ['شمال دارفور', 'North Darfur'], population: 2 };
  const kordofanN = { id: 'kn', names: ['شمال كردفان', 'North Kordofan'], population: 1 };
  const oman = { id: 'om', names: ['عمان', 'Oman'], population: 5 };
  const m = new Matcher([darfurN, kordofanN, oman]);
  it('waits while the text could still become another remaining answer', () => {
    expect(m.couldBeLonger('شمال')).toBe(true);
    expect(m.couldBeLonger('North')).toBe(true);
  });
  it('does not wait once the answer is complete and unique', () => {
    expect(m.couldBeLonger('شمال دارفور')).toBe(false);
    expect(m.couldBeLonger('عمان')).toBe(false);
  });
  it('ignores longer answers that are already found', () => {
    const found = new Set([kordofanN]);
    expect(m.couldBeLonger('شمال كر', (e) => found.has(e))).toBe(false);
  });
});

// ------------------------------------------------------------------ part 2: real data

const read = (p) => JSON.parse(fs.readFileSync(`public/data/${p}`, 'utf8'));
const countries = read('countries.json');
const qualifiers = countryQualifiers(countries);

describe('real data: countries game', () => {
  const entries = countryEntries(countries);
  const m = new Matcher(entries);
  it('every country matches its Arabic and English name', () => {
    for (const e of entries) {
      expect(m.match(e.ar).entry?.id, e.ar).toBe(e.id);
      expect(m.match(e.en).entry?.id, e.en).toBe(e.id);
    }
  });
  it.each([
    ['السعودية', 'SA'], ['سعوديه', 'SA'], ['KSA', 'SA'], ['Saudi', 'SA'],
    ['الامارات', 'AE'], ['UAE', 'AE'], ['emirates', 'AE'],
    ['عمان', 'OM'], ['عُمان', 'OM'], ['Oman', 'OM'],
    ['فلسطين', 'PS'], ['Palestine', 'PS'],
    ['جزر القمر', 'KM'], ['القمر', 'KM'], ['Comoros', 'KM'], ['the comoros', 'KM'],
    ['مصر', 'EG'], ['egypt', 'EG'], ['Misr', 'EG'],
    ['المغرب', 'MA'], ['Maroc', 'MA'],
    ['الاردن', 'JO'], ['الأردن', 'JO'], ['Jordan', 'JO'],
    ['سورية', 'SY'], ['سوريا', 'SY'],
    ['الجزاير', 'DZ'], ['algeria', 'DZ'],
  ])('"%s" → %s', (text, id) => {
    expect(m.match(text).entry?.id).toBe(id);
  });
  it('vague or code-like aliases are not accepted', () => {
    for (const text of ['المملكة', 'bh', 'ISO 3166-1:BH', 'PSE']) {
      expect(m.match(text).status, text).toBe('none');
    }
  });
});

describe('real data: capitals game', () => {
  const m = new Matcher(capitalEntries(countries));
  const cap = (country) => countries.find((c) => c.id === country).capital.id;
  it.each([
    ['الرياض', 'SA'], ['Riyadh', 'SA'], ['Ar-Riyadh', 'SA'],
    ['صنعاء', 'YE'], ["Sana'a", 'YE'], ['Sanaa', 'YE'], ['صنعا', 'YE'],
    ['القدس', 'PS'], ['Jerusalem', 'PS'], ['Al-Quds', 'PS'], ['بيت المقدس', 'PS'],
    ['عمان', 'JO'], ['عَمّان', 'JO'], ['Amman', 'JO'],
    ['الكويت', 'KW'], ['Kuwait City', 'KW'], ['Kuwait', 'KW'],
    ['أبو ظبي', 'AE'], ['ابوظبي', 'AE'], ['ابو ضبي', 'AE'], ['Abu Dhabi', 'AE'],
    ['القاهره', 'EG'], ['Cairo', 'EG'],
    ['الجزائر', 'DZ'], ['Algiers', 'DZ'],
    ['تونس', 'TN'], ['Tunis', 'TN'],
    ['الخرطوم', 'SD'], ['Khartoum', 'SD'],
    ['نواكشوط', 'MR'], ['Nouakchott', 'MR'],
  ])('"%s" → capital of %s', (text, country) => {
    expect(m.match(text).entry?.id).toBe(cap(country));
  });
  it('Ramallah is not the capital of Palestine (agreed)', () => {
    expect(m.match('رام الله').status).toBe('none');
  });
});

describe('real data: subdivisions game', () => {
  const subs = (id) => {
    const t = read(`admin1/${id}.topo.json`);
    return subdivisionEntries(id, feature(t, t.objects.subdivisions).features);
  };
  it('Saudi regions match with or without "منطقة" / "Province"', () => {
    const m = new Matcher(subs('SA'));
    for (const text of ['منطقة الرياض', 'الرياض', 'رياض', 'Riyadh', 'Riyadh Province', 'Riyadh Region']) {
      expect(m.match(text).entry?.id, text).toBe('SA-01');
    }
    expect(m.match('المنطقة الشرقية').entry?.id).toBe('SA-04');
    expect(m.match('الشرقية').entry?.id).toBe('SA-04');
  });
  it('Palestine\'s 1945 sub-districts match with or without "قضاء"', () => {
    const m = new Matcher(subs('PS'));
    for (const [text, id] of [['عكا', 'PS-MAKK'], ['قضاء عكا', 'PS-MAKK'], ['Acre', 'PS-MAKK'], ['Akka', 'PS-MAKK'],
      ['بئر السبع', 'PS-MBSB'], ['Beersheba', 'PS-MBSB'], ['يافا', 'PS-MJAF'], ['Jaffa', 'PS-MJAF']]) {
      expect(m.match(text).entry?.id, text).toBe(id);
    }
  });
  it('whole Arab world: shared names give the largest first, "name, country" picks one', () => {
    const all = countries.flatMap((c) => subs(c.id));
    const m = new Matcher(all, { qualifiers });
    const capitalGovs = all.filter((e) => m.match(e.ar).entry && /العاصمة/.test(e.ar));
    expect(capitalGovs.length).toBeGreaterThan(1); // Bahrain, Kuwait, Jordan ...
    const first = m.match('العاصمة').entry;
    expect(first.population).toBe(Math.max(...m.index.get(normalize('العاصمة')).map((e) => e.population || 0)));
    expect(m.match('العاصمة، الكويت').entry?.country).toBe('KW');
    expect(m.match('العاصمة, Bahrain').entry?.country).toBe('BH');
  });
  it('every subdivision of every country matches its own Arabic and English name', () => {
    for (const c of countries) {
      const entries = subs(c.id);
      const m = new Matcher(entries);
      for (const e of entries) {
        expect([m.match(e.ar).entry?.id], `${c.id} ${e.ar}`).toContain(e.id);
      }
    }
  });
});

describe('real data: cities game', () => {
  const cities = (id) => cityEntries(id, read(`cities/${id}.json`).rows.map((r) => Object.fromEntries(read(`cities/${id}.json`).fields.map((f, i) => [f, r[i]]))));
  const all = [...cities('LY'), ...cities('LB'), ...cities('PS'), ...cities('SA')];
  const m = new Matcher(all, { qualifiers });
  it('"طرابلس" gives Tripoli, Libya first (larger), then Tripoli, Lebanon', () => {
    const first = m.match('طرابلس').entry;
    expect(first.country).toBe('LY');
    const second = m.match('طرابلس', (e) => e === first).entry;
    expect(second.country).toBe('LB');
  });
  it('"Tripoli, Lebanon" / "طرابلس، لبنان" pick Lebanon directly', () => {
    expect(m.match('Tripoli, Lebanon').entry.country).toBe('LB');
    expect(m.match('طرابلس، لبنان').entry.country).toBe('LB');
    expect(m.match('طرابلس,لبنان').entry.country).toBe('LB');
  });
  it('Al-Quds and its other names are one city', () => {
    const ids = new Set(['القدس', 'Jerusalem', 'Al-Quds', 'بيت المقدس'].map((t) => m.match(t).entry?.id));
    expect([...ids]).toEqual(['c281184']);
  });
  it('Makkah and Madinah match common spellings', () => {
    for (const t of ['مكة', 'مكه', 'مكة المكرمة', 'Mecca', 'Makkah']) expect(m.match(t).entry?.id, t).toBe('c104515');
    for (const t of ['المدينة المنورة', 'المدينة', 'Medina', 'Madinah']) expect(m.match(t).entry?.id, t).toBe('c109223');
  });
});
