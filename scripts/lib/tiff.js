// Reads a one-band GeoTIFF of numbers (such as WorldPop's population grids) without extra packages:
// plain or big TIFF, in strips or tiles, uncompressed, LZW or deflate.
//
//   const t = openTiff('file.tif');  t.value(col, row)  t.colRow(lon, lat)  t.lonLat(col, row)

import fs from 'node:fs';
import zlib from 'node:zlib';

const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 11: 4, 12: 8, 13: 4, 16: 8, 17: 8, 18: 8 };

/** TIFF's LZW: codes of 9–12 bits, high bit first. */
export function lzw(input, outLength) {
  const out = Buffer.alloc(outLength);
  const prefix = new Int32Array(4097), last = new Uint8Array(4097), length = new Int32Array(4097);
  for (let i = 0; i < 256; i++) { last[i] = i; length[i] = 1; prefix[i] = -1; }
  let bits = 9, next = 258, previous = -1, pos = 0, buffer = 0, have = 0, at = 0;
  const write = (code) => {
    let p = at + length[code] - 1;
    at = p + 1;
    let first = 0;
    for (let c = code; c >= 0; c = prefix[c]) { first = last[c]; if (p < outLength) out[p] = first; p--; }
    return first;
  };
  while (at < outLength) {
    while (have < bits && pos < input.length) { buffer = ((buffer << 8) | input[pos++]) & 0xffffff; have += 8; }
    if (have < bits) break;
    const code = (buffer >> (have - bits)) & ((1 << bits) - 1);
    have -= bits;
    if (code === 257) break;
    if (code === 256) { bits = 9; next = 258; previous = -1; continue; }
    if (previous < 0) write(code);
    else if (code < next) {
      const first = write(code);
      prefix[next] = previous; last[next] = first; length[next] = length[previous] + 1; next++;
    } else {
      let c = previous; while (prefix[c] >= 0) c = prefix[c];
      prefix[next] = previous; last[next] = last[c]; length[next] = length[previous] + 1; next++;
      write(code);
    }
    previous = code;
    if (next >= (1 << bits) - 1 && bits < 12) bits++;
  }
  return out;
}

export function openTiff(file) {
  const fd = fs.openSync(file, 'r');
  const read = (at, n) => { const b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, Number(at)); return b; };
  const head = read(0, 16);
  if (head.toString('latin1', 0, 2) !== 'II') throw new Error('not a little-endian TIFF');
  const big = head.readUInt16LE(2) === 43;
  const ifd = big ? Number(head.readBigUInt64LE(8)) : head.readUInt32LE(4);
  const n = big ? Number(read(ifd, 8).readBigUInt64LE(0)) : read(ifd, 2).readUInt16LE(0);
  const one = (b, type, i) => (type === 3 ? b.readUInt16LE(i * 2) : type === 4 || type === 13 ? b.readUInt32LE(i * 4) : type === 12 ? b.readDoubleLE(i * 8) : type === 11 ? b.readFloatLE(i * 4) : type === 16 || type === 17 || type === 18 ? Number(b.readBigUInt64LE(i * 8)) : b[i]);
  const tags = {};
  const width = big ? 20 : 12;
  for (let i = 0; i < n; i++) {
    const e = read(ifd + (big ? 8 : 2) + i * width, width);
    const type = e.readUInt16LE(2);
    const count = big ? Number(e.readBigUInt64LE(4)) : e.readUInt32LE(4);
    const bytes = (SIZE[type] || 1) * count;
    const inline = big ? 8 : 4;
    const data = bytes <= inline ? e.subarray(width - inline) : read(big ? Number(e.readBigUInt64LE(12)) : e.readUInt32LE(8), bytes);
    tags[e.readUInt16LE(0)] = type === 2 ? data.toString('latin1', 0, count - 1) : Array.from({ length: count }, (_, k) => one(data, type, k));
  }
  const W = tags[256][0], H = tags[257][0];
  const bits = tags[258][0], format = tags[339]?.[0] ?? 1, compression = tags[259]?.[0] ?? 1, predictor = tags[317]?.[0] ?? 1;
  if (bits !== 32 || format !== 3) throw new Error(`expected 32-bit floats, found ${bits} bits, format ${format}`);
  const tiled = !!tags[322];
  const tw = tiled ? tags[322][0] : W, th = tiled ? tags[323][0] : tags[278][0];
  const offsets = tags[324] || tags[273], counts = tags[325] || tags[279];
  const across = Math.ceil(W / tw);
  const noData = tags[42113] !== undefined ? Number(String(tags[42113]).replace(/\0/g, '')) : null;
  const cache = new Map();

  function block(i) {
    if (cache.has(i)) return cache.get(i);
    const rows = tiled ? th : Math.min(th, H - i * th);
    const size = tw * rows * 4;
    let values = null;
    if (counts[i]) {
      const raw = read(offsets[i], counts[i]);
      const b = compression === 1 ? raw : compression === 5 ? lzw(raw, size) : compression === 8 || compression === 32946 ? zlib.inflateSync(raw) : null;
      if (!b) throw new Error('unknown compression ' + compression);
      if (predictor === 2) {
        for (let r = 0; r < rows; r++) for (let c = 1; c < tw; c++) { const k = (r * tw + c) * 4; b.writeUInt32LE((b.readUInt32LE(k) + b.readUInt32LE(k - 4)) >>> 0, k); }
        values = new Float32Array(tw * rows).map((_, k) => b.readFloatLE(k * 4));
      } else if (predictor === 3) { // floating point: bytes are differences, stored plane by plane
        values = new Float32Array(tw * rows);
        const four = Buffer.alloc(4);
        for (let r = 0; r < rows; r++) {
          const line = b.subarray(r * tw * 4, (r + 1) * tw * 4);
          for (let k = 1; k < line.length; k++) line[k] = (line[k] + line[k - 1]) & 255;
          for (let c = 0; c < tw; c++) { for (let p = 0; p < 4; p++) four[p] = line[p * tw + c]; values[r * tw + c] = four.readFloatBE(0); }
        }
      } else values = new Float32Array(tw * rows).map((_, k) => b.readFloatLE(k * 4));
    }
    if (cache.size > 600) cache.delete(cache.keys().next().value);
    cache.set(i, values);
    return values;
  }
  const [sx, sy] = tags[33550], [, , , ox, oy] = tags[33922];
  return {
    width: W, height: H, info: { compression, predictor, tiled, tw, th, noData, sx, sy, ox, oy },
    /** The number at a cell; 0 where there is no data. */
    value(col, row) {
      if (col < 0 || row < 0 || col >= W || row >= H) return 0;
      const v = block(Math.floor(row / th) * across + Math.floor(col / tw))?.[(row % th) * tw + (col % tw)];
      return v === undefined || Number.isNaN(v) || v === noData || v < 0 ? 0 : v;
    },
    colRow: (lon, lat) => [Math.floor((lon - ox) / sx), Math.floor((oy - lat) / sy)],
    lonLat: (col, row) => [ox + (col + 0.5) * sx, oy - (row + 0.5) * sy],
  };
}
