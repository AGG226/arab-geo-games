// Tiny wrapper around mapshaper's Node API so pipeline scripts can pass GeoJSON
// objects in memory instead of juggling temporary files.
//
//   const out = await ms('-i in.json -dissolve2 id -o out.json', { 'in.json': geojson });
//   out['out.json']  // -> parsed GeoJSON / TopoJSON object

import mapshaper from 'mapshaper';

export async function ms(commands, inputs = {}) {
  const files = {};
  for (const [name, value] of Object.entries(inputs)) {
    files[name] = typeof value === 'string' ? value : JSON.stringify(value);
  }
  const output = await mapshaper.applyCommands(commands, files);
  const parsed = {};
  for (const [name, value] of Object.entries(output)) {
    parsed[name] = JSON.parse(typeof value === 'string' ? value : Buffer.from(value).toString('utf8'));
  }
  return parsed;
}
