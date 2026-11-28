// The 22 Arab League members, used by every pipeline step.
// iso2 = two-letter code (used for file names and flags), iso3 = three-letter code
// (used by Natural Earth and geoBoundaries), wikidata = the country's Wikidata item.

export const ARAB_COUNTRIES = [
  { iso2: 'DZ', iso3: 'DZA', wikidata: 'Q262' },  // Algeria
  { iso2: 'BH', iso3: 'BHR', wikidata: 'Q398' },  // Bahrain
  { iso2: 'KM', iso3: 'COM', wikidata: 'Q970' },  // Comoros
  { iso2: 'DJ', iso3: 'DJI', wikidata: 'Q977' },  // Djibouti
  { iso2: 'EG', iso3: 'EGY', wikidata: 'Q79' },   // Egypt
  { iso2: 'IQ', iso3: 'IRQ', wikidata: 'Q796' },  // Iraq
  { iso2: 'JO', iso3: 'JOR', wikidata: 'Q810' },  // Jordan
  { iso2: 'KW', iso3: 'KWT', wikidata: 'Q817' },  // Kuwait
  { iso2: 'LB', iso3: 'LBN', wikidata: 'Q822' },  // Lebanon
  { iso2: 'LY', iso3: 'LBY', wikidata: 'Q1016' }, // Libya
  { iso2: 'MR', iso3: 'MRT', wikidata: 'Q1025' }, // Mauritania
  { iso2: 'MA', iso3: 'MAR', wikidata: 'Q1028' }, // Morocco
  { iso2: 'OM', iso3: 'OMN', wikidata: 'Q842' },  // Oman
  { iso2: 'PS', iso3: 'PSE', wikidata: 'Q219060' }, // Palestine
  { iso2: 'QA', iso3: 'QAT', wikidata: 'Q846' },  // Qatar
  { iso2: 'SA', iso3: 'SAU', wikidata: 'Q851' },  // Saudi Arabia
  { iso2: 'SO', iso3: 'SOM', wikidata: 'Q1045' }, // Somalia
  { iso2: 'SD', iso3: 'SDN', wikidata: 'Q1049' }, // Sudan
  { iso2: 'SY', iso3: 'SYR', wikidata: 'Q858' },  // Syria
  { iso2: 'TN', iso3: 'TUN', wikidata: 'Q948' },  // Tunisia
  { iso2: 'AE', iso3: 'ARE', wikidata: 'Q878' },  // United Arab Emirates
  { iso2: 'YE', iso3: 'YEM', wikidata: 'Q805' },  // Yemen
];

export const ARAB_ISO3 = ARAB_COUNTRIES.map((c) => c.iso3);
export const ARAB_ISO2 = ARAB_COUNTRIES.map((c) => c.iso2);
