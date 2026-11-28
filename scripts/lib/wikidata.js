// Helpers for querying Wikidata (CC0) through its public SPARQL endpoint.
// Results are cached in scripts/.cache/wikidata/ so re-running the pipeline is fast
// and does not hammer the service.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { CACHE } from './io.js';

const ENDPOINT = 'https://query.wikidata.org/sparql';
const DIR = path.join(CACHE, 'wikidata');
fs.mkdirSync(DIR, { recursive: true });

/** Run a SPARQL query and return the result rows as plain objects { var: value }. */
export async function sparql(query) {
  const hash = crypto.createHash('sha1').update(query).digest('hex').slice(0, 16);
  const file = path.join(DIR, hash + '.json');
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));

  let wait = 3000;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          Accept: 'application/sparql-results+json',
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'arab-geo-games-data-pipeline/0.1',
        },
        body: 'query=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(120000),
      });
      if (res.ok) {
        const json = await res.json();
        const rows = json.results.bindings.map((b) =>
          Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
        fs.writeFileSync(file, JSON.stringify(rows));
        return rows;
      }
      console.log(`    Wikidata HTTP ${res.status}, retrying in ${wait / 1000}s`);
    } catch (err) {
      console.log(`    Wikidata error (${err.message}), retrying in ${wait / 1000}s`);
    }
    await new Promise((r) => setTimeout(r, wait));
    wait *= 2;
  }
  throw new Error('Wikidata query failed repeatedly');
}

/** "http://www.wikidata.org/entity/Q123" -> "Q123" */
export const qid = (uri) => uri?.split('/').pop();

/** Split an array into chunks of n. */
export const chunks = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

/**
 * For a list of item ids, fetch: Arabic/English labels, aliases, population (+ year),
 * capital (P36, current only) and coordinates (P625).
 * Returns { Q123: { ar, en, aliasesAr:[], aliasesEn:[], population, populationYear, capital, coord:[lon,lat] } }
 */
export async function fetchPlaces(ids) {
  const out = {};
  for (const id of ids) out[id] = { aliasesAr: [], aliasesEn: [], populations: [] };

  for (const batch of chunks(ids, 150)) {
    const values = batch.map((q) => `wd:${q}`).join(' ');
    // Labels and aliases
    const names = await sparql(`
      SELECT ?item ?lang ?label ?kind WHERE {
        VALUES ?item { ${values} }
        { ?item rdfs:label ?label. BIND("label" AS ?kind) }
        UNION { ?item skos:altLabel ?label. BIND("alias" AS ?kind) }
        FILTER(LANG(?label) IN ("ar", "en"))
        BIND(LANG(?label) AS ?lang)
      }`);
    for (const r of names) {
      const p = out[qid(r.item)];
      if (r.kind === 'label') p[r.lang] = r.label;
      else (r.lang === 'ar' ? p.aliasesAr : p.aliasesEn).push(r.label);
    }
    // Population statements, with their date and rank
    const pops = await sparql(`
      SELECT ?item ?pop ?date ?rank WHERE {
        VALUES ?item { ${values} }
        ?item p:P1082 ?st. ?st ps:P1082 ?pop; wikibase:rank ?rank.
        FILTER(?rank != wikibase:DeprecatedRank)
        OPTIONAL { ?st pq:P585 ?date }
      }`);
    for (const r of pops) {
      out[qid(r.item)].populations.push({
        value: Math.round(Number(r.pop)),
        year: r.date ? Number(r.date.slice(0, 4)) : null,
        preferred: r.rank.endsWith('PreferredRank'),
      });
    }
    // Current capital (no end date) and coordinates
    const caps = await sparql(`
      SELECT ?item ?capital ?coord WHERE {
        VALUES ?item { ${values} }
        OPTIONAL { ?item p:P36 ?cst. ?cst ps:P36 ?capital. FILTER NOT EXISTS { ?cst pq:P582 ?end } }
        OPTIONAL { ?item wdt:P625 ?coord }
      }`);
    for (const r of caps) {
      const p = out[qid(r.item)];
      if (r.capital && !p.capital) p.capital = qid(r.capital);
      if (r.coord && !p.coord) {
        const m = r.coord.match(/Point\(([-\d.eE]+) ([-\d.eE]+)\)/);
        if (m) p.coord = [Number(m[1]), Number(m[2])];
      }
    }
  }

  // Choose one population figure per place: the latest dated preferred-rank value,
  // otherwise the latest dated value of any rank.
  for (const p of Object.values(out)) {
    const dated = p.populations.filter((x) => x.year);
    const pool = dated.some((x) => x.preferred) ? dated.filter((x) => x.preferred) : dated;
    const best = pool.sort((a, b) => b.year - a.year)[0];
    if (best) { p.population = best.value; p.populationYear = best.year; }
    delete p.populations;
  }
  return out;
}
