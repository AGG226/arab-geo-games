// File helpers shared by the pipeline steps.

import fs from 'node:fs';
import path from 'node:path';
import mapshaper from 'mapshaper';

export const CACHE = path.resolve('scripts/.cache');

export const readJSON = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
export const writeJSON = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data));
};
export const cacheJSON = (name) => readJSON(path.join(CACHE, name));

/**
 * Read a Natural Earth shapefile (unzipped in scripts/.cache/<dir>/) as GeoJSON,
 * keeping only the listed fields (comma-separated).
 */
export async function readShp(dir, fields) {
  const shp = fs.readdirSync(path.join(CACHE, dir)).find((f) => f.endsWith('.shp'));
  const base = path.join(CACHE, dir, shp.replace(/\.shp$/, ''));
  const inputs = {};
  for (const ext of ['shp', 'dbf', 'prj', 'shx']) inputs[`in.${ext}`] = fs.readFileSync(`${base}.${ext}`);
  const out = await mapshaper.applyCommands(
    `-i in.shp encoding=utf8 -filter-fields ${fields} -o out.json format=geojson`, inputs);
  return JSON.parse(Buffer.from(out['out.json']).toString('utf8'));
}

/** Unzip a downloaded Natural Earth zip into scripts/.cache/<name>/ if not done yet. */
export async function unzipOnce(name) {
  const dir = path.join(CACHE, name);
  if (fs.existsSync(dir) && fs.readdirSync(dir).some((f) => f.endsWith('.shp'))) return;
  const { execFileSync } = await import('node:child_process');
  fs.mkdirSync(dir, { recursive: true });
  execFileSync('unzip', ['-oq', path.join(CACHE, name + '.zip'), '-d', dir]);
}
