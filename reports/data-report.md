# Data pipeline report

Generated 2026-11-28 by `npm run data`. Re-run the pipeline to refresh it.

## Subdivision sources

| Country | Units | Source | Licence | Why |
|---|---|---|---|---|
| Algeria | 58 | OpenStreetMap | ODbL 1.0 | geoBoundaries and Natural Earth have the pre-2019 48 wilayas. OSM has the 58, and also 6 of the 11 wilayas created by Law 26-06 (2026). Those 6 are merged back into their parent wilayas until boundaries for all 69 exist. |
| Bahrain | 4 | geoBoundaries ADM1 (OpenStreetMap, Wambacher, 2017) | Open Data Commons Open Database License 1.0 |  |
| Comoros | 3 | geoBoundaries ADM1 (OpenStreetMap, Wambacher, 2017) | Open Data Commons Open Database License 1.0 |  |
| Djibouti | 6 | geoBoundaries ADM1 (Natural Earth, 2021) | Public Domain |  |
| Egypt | 27 | geoBoundaries ADM1 (OpenStreetMap, Wambacher, 2017) | Open Data Commons Open Database License 1.0 |  |
| Iraq | 18 | geoBoundaries ADM1 (geoBoundaries, Wikimedia Commons, 2022) | CC0 1.0 Universal (CC0 1.0) Public Domain Dedication |  |
| Jordan | 12 | geoBoundaries ADM1 (geoBoundaries, Wikimedia, 2006) | Creative Commons Attribution 2.5 Generic |  |
| Kuwait | 6 | geoBoundaries ADM1 (OpenStreetMap, Wambacher, 2017) | Open Data Commons Open Database License 1.0 |  |
| Lebanon | 9 | geoBoundaries ADM1 (geoBoundaries, Wikimedia Commons, 2017) | Public Domain | Keserwan-Jbeil governorate (created 2017, 9th governorate) has no ISO code yet; 'LB-KJ' is our own id for it. |
| Libya | 22 | geoBoundaries ADM1 (Natural Earth, 2021) | Public Domain | geoBoundaries writes Al Jufrah's ISO code as LY-JUU; the real code is LY-JU. |
| Mauritania | 15 | OpenStreetMap | ODbL 1.0 | geoBoundaries and Natural Earth have Nouakchott as one wilaya; it was split into three in 2014 (15 wilayas). |
| Morocco | 12 | geoBoundaries ADM1 (OpenStreetMap, Wambacher, 2017) | Open Data Commons Open Database License 1.0 |  |
| Oman | 11 | Natural Earth admin-1 | Public domain | geoBoundaries has Oman's 7 pre-2011 regions; Natural Earth has the current 11 governorates. |
| Palestine | 16 | Traced from the 1945 map on Wikimedia Commons | CC BY-SA 3.0 | Your decision (2026-11-28): Palestine uses its 16 sub-districts of 1945, traced from the Wikimedia Commons map by scripts/03b-palestine-mandate.js (see data/palestine-mandate.json). |
| Qatar | 8 | geoBoundaries ADM1 (geoBoundaries, Qatar Open Data Portal, 2015) | Creative Commons Attribution 4.0 International (CC BY 4.0) |  |
| Saudi Arabia | 13 | geoBoundaries ADM1 (OpenStreetMap, Wambacher, 2017) | Open Data Commons Open Database License 1.0 |  |
| Somalia | 18 | geoBoundaries ADM1 (OpenStreetMap, Wambacher, 2015) | Open Data Commons Open Database License 1.0 |  |
| Sudan | 19 | geoBoundaries ADM1 (Information Management Working Group (IMWG), OCHA ROSEA, 2020) | Creative Commons Attribution 3.0 Intergovernmental Organisations (CC BY 3.0 IGO) | Abyei is part of Sudan and appears as its own unit, the Abyei Area (your decision, 2026-11-28). It has no ISO code; 'SD-AB' is our own id. |
| Syria | 14 | geoBoundaries ADM1 (United Nations Cartographic Section (UNCS) and United Nations Office for the Coordination of Humanitarian Affairs (UNOCHA), OCHA ROSC, 2017) | Creative Commons Attribution 3.0 Intergovernmental Organisations (CC BY 3.0 IGO) |  |
| Tunisia | 24 | geoBoundaries ADM1 (OpenStreetMap, Wambacher, 2017) | Open Data Commons Open Database License 1.0 |  |
| United Arab Emirates | 7 | geoBoundaries ADM1 (OpenStreetMap, Wambacher, 2017) | Open Data Commons Open Database License 1.0 |  |
| Yemen | 22 | geoBoundaries ADM1 (OpenStreetMap, Wambacher, 2017) | Open Data Commons Open Database License 1.0 |  |

## Population figures for merged areas

- **Palestine**: 15,000,000 (2021), approximate composite (see data/population-overrides.json); capital Al-Quds (Jerusalem).
- **Morocco**: 36,800,000 (2024) (Wikidata); capital Rabat.
- **Somalia**: 11,000,000 (2017) (Wikidata); capital Mogadishu.
- **Syria**: 23,900,000 (2024) (Wikidata); capital Damascus.
- **Egypt**: 115,000,000 (2023) (Wikidata); capital Cairo.

## Palestine's 1945 sub-districts: modern population (sum of the cities inside)

| Sub-district | Population | Places counted | Latest year |
|---|---|---|---|
| عكا — Akka (Acre) | 578,691 | 89 | 2023 |
| صفد — Safad | 125,214 | 41 | 2021 |
| طبريا — Tabariya (Tiberias) | 109,038 | 33 | 2021 |
| الناصرة — Al-Nasira (Nazareth) | 381,310 | 39 | 2021 |
| بيسان — Baysan (Beisan) | 33,221 | 15 | 2019 |
| حيفا — Haifa | 1,088,554 | 88 | 2025 |
| جنين — Jenin | 355,451 | 74 | 2021 |
| طولكرم — Tulkarm | 1,084,483 | 123 | 2025 |
| نابلس — Nablus | 468,452 | 99 | 2022 |
| يافا — Yafa (Jaffa) | 2,172,780 | 30 | 2021 |
| الرملة — Al-Ramla (Ramle) | 866,837 | 84 | 2021 |
| رام الله — Ramallah | 262,854 | 65 | 2024 |
| القدس — Al-Quds (Jerusalem) | 1,815,411 | 106 | 2024 |
| الخليل — Al-Khalil (Hebron) | 604,917 | 79 | 2021 |
| غزة — Gaza | 1,916,618 | 88 | 2021 |
| بئر السبع — Bir al-Sabi' (Beersheba) | 794,488 | 75 | 2025 |

Together: 12,658,319, which is 84% of Palestine's figure of 15,000,000. The rest is people in villages under 500 inhabitants, places without a population figure, and the settlements left out of the city list.

## Still missing after the pipeline (66)

Subdivisions where Wikidata has no population with a year, or no capital/seat. Add corrections to `data/subdivision-overrides.json`.

- **population** (63): DZ-06 Béjaïa Province, DZ-55 Touggourt Province, DZ-57 El M'Ghair Province, DZ-58 El Meniaa Province, DZ-51 Ouled Djellal Province, KM-M Mohéli, KM-A Anjouan, DJ-AS Ali Sabieh Region, DJ-AR Arta Region, DJ-DI Dikhil Region, DJ-TA Tadjourah Region, JO-IR Irbid Governorate, JO-AT Tafilah Governorate, JO-AQ Aqaba Governorate, JO-AZ Zarqa Governorate, KW-KU Capital Governorate, KW-FA Farwaniya Governorate, KW-HA Hawalli, KW-JA Al Jahra Governorate, KW-MU Mubarak Al-Kabeer Governorate, LB-BH Baalbek-Hermel Governorate, LB-BA Beirut Governorate, LB-AS North Governorate, LB-AK Akkar Governorate, LB-KJ Keserwan-Jbeil Governorate, LY-NL Nalut District, LY-NQ Nuqat al Khams District, LY-MQ Murzuq District, LY-BU Butnan District, LY-WA Al Wahat District, LY-WS Wadi al Shatii District, LY-GT Ghat District, LY-MI Misurata Municipality, LY-MB Murqub, LY-TB Tripoli District, LY-ZA Zawiya District, LY-DR Derna District, LY-JA Jabal al Akhdar, LY-MJ Marj District, LY-JI Jafara, LY-JU Jufra, LY-SB Sabha District, LY-WD Wadi al Hayaa District, MR-09 Tagant, QA-MS Al Shamal, QA-RA Al Rayyan Municipality, QA-US Umm Salal Municipality, SO-HI Hiran, SO-BK Bakool, SO-GE Gedo, SO-SD Middle Shebelle, SO-WO Woqooyi Galbeed, SO-NU Nugal, SO-MU Mudug, SO-JD Middle Juba, SO-SH Lower Shebelle, SO-GA Galguduud, SO-BY Bay, SO-BR Bari, SD-AB Abyei Area, SD-DE East Darfur, SD-DN North Darfur, SD-DW West Darfur
- **capital** (3): BH-17 Northern Governorate, BH-14 Southern Governorate, QA-ZA Al Daayen

## Cities

- Total: 4,373 cities
- Population from Wikidata, with a year: 615
- Population from GeoNames (shown as approximate, no year): 3,109
- No population at all: 649
- Settlements left out (answer 4): 24 — Kiryat Netafim, Har Adar, Kokhav HaShaẖar, H̱ispin, H̱ad Nes, Hashmonaim, Beit Horon, Na'ale, Giv'on HaHadasha, Nahliel, Talmon, Dolev, Ariel, Revava, Yiẕhar, Shave Shomeron, Rosh Ẕurim, Pesagot, Ofra, Kefar ‘Eẕyon, Kefar Adummim, Har Gillo, Barqan, Itamar

| Country | Cities | Without an Arabic name |
|---|---|---|
| Algeria | 352 | 200 |
| Bahrain | 12 | 0 |
| Comoros | 118 | 62 |
| Djibouti | 31 | 12 |
| Egypt | 252 | 41 |
| Iraq | 174 | 12 |
| Jordan | 146 | 8 |
| Kuwait | 21 | 3 |
| Lebanon | 53 | 5 |
| Libya | 119 | 27 |
| Mauritania | 84 | 60 |
| Morocco | 500 | 424 |
| Oman | 39 | 6 |
| Palestine | 1,130 | 491 |
| Qatar | 22 | 1 |
| Saudi Arabia | 159 | 45 |
| Somalia | 77 | 38 |
| Sudan | 112 | 56 |
| Syria | 327 | 10 |
| Tunisia | 282 | 185 |
| United Arab Emirates | 52 | 19 |
| Yemen | 311 | 16 |
