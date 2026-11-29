// A small Vite plugin: a short code for every file in public/data/, made from its content.
// The site adds it to the file's address (see dataUrl in src/data.js), so after an update
// browsers download the changed files, and keep using their copies of the others.

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const ID = 'virtual:data-versions';

/** { "countries.json": "1a2b3c4d", "cities/SA.json": ..., ... } */
export function readVersions(dir) {
  const versions = {};
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const file = path.join(d, entry.name);
      if (entry.isDirectory()) walk(file);
      else versions[path.relative(dir, file).split(path.sep).join('/')] = createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 8);
    }
  };
  walk(dir);
  return versions;
}

export function dataVersions() {
  let building = false;
  let dir;
  return {
    name: 'data-versions',
    configResolved(config) {
      building = config.command === 'build';
      dir = path.join(config.publicDir, 'data');
    },
    resolveId: (id) => (id === ID ? '\0' + ID : null),
    load(id) {
      if (id !== '\0' + ID) return null;
      // While developing (npm run dev) files are never kept by the browser, so no codes
      return `export default ${JSON.stringify(building ? readVersions(dir) : {})};`;
    },
  };
}
