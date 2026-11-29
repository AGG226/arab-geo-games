// Data files are asked for with a code that changes when their content does.
//   npm test

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readVersions } from '../scripts/lib/data-versions.js';

describe('data file versions', () => {
  it('covers every data file', () => {
    const versions = readVersions(path.resolve('public/data'));
    for (const file of ['countries.json', 'world.topo.json', 'lakes.topo.json', 'cities/SA.json', 'admin1/EG.topo.json', 'world/states.json', 'world/cities/US.json']) {
      expect(versions[file], file).toMatch(/^[0-9a-f]{8}$/);
    }
  });
  it('changes only for a file whose content changed', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'versions-'));
    fs.mkdirSync(path.join(dir, 'cities'));
    fs.writeFileSync(path.join(dir, 'a.json'), '1');
    fs.writeFileSync(path.join(dir, 'cities', 'b.json'), '2');
    const before = readVersions(dir);
    fs.writeFileSync(path.join(dir, 'cities', 'b.json'), '3');
    const after = readVersions(dir);
    fs.rmSync(dir, { recursive: true });
    expect(Object.keys(before)).toEqual(['a.json', 'cities/b.json']);
    expect(after['a.json']).toBe(before['a.json']);
    expect(after['cities/b.json']).not.toBe(before['cities/b.json']);
  });
});
