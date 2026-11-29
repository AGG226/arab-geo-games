// A Vite plugin that keeps the whole-world games' data behind the lock.
//
// A check on addresses starting with /data/world/ is not enough: file servers decode
// addresses, so "/data/%77orld/..." would slip past it. Instead, every build moves the
// files into a folder with a random name that nobody can guess, and writes that name into
// server/world-folder.js, which only the server code sees (functions/data/world/[[path]].js).

import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const FILE = path.resolve(import.meta.dirname, '../../server/world-folder.js');
const write = (name) => fs.writeFileSync(FILE, `// Made by scripts/lib/world-folder.js at every build; not in git.\nexport const WORLD_FOLDER = '${name}';\n`);

export function worldFolder() {
  let name = null;
  let outDir;
  return {
    name: 'world-folder',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
      if (config.command === 'build' && !process.env.VITEST) {
        name = `w${randomBytes(24).toString('hex')}`;
        write(name);
      } else if (!fs.existsSync(FILE)) write('world-not-built'); // tests and development
    },
    closeBundle() {
      if (name) fs.renameSync(path.join(outDir, 'data/world'), path.join(outDir, name));
    },
  };
}
