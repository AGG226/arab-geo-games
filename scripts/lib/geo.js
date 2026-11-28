// Small geometry helpers used by the pipeline.
//
// We use simple "planar" math on longitude/latitude. That is accurate enough for
// deciding which country or subdivision a city dot falls in, and it does not care
// about the ring winding order (which differs between tools).

/** Bounding box [minLon, minLat, maxLon, maxLat] of any GeoJSON geometry. */
export function bbox(geometry) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  const walk = (c) => {
    if (typeof c[0] === 'number') {
      if (c[0] < b[0]) b[0] = c[0];
      if (c[1] < b[1]) b[1] = c[1];
      if (c[0] > b[2]) b[2] = c[0];
      if (c[1] > b[3]) b[3] = c[1];
    } else c.forEach(walk);
  };
  walk(geometry.coordinates);
  return b;
}

/** Is point [lon, lat] inside one ring? (ray casting) */
function inRing(pt, ring) {
  const [x, y] = pt;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Is point inside a Polygon/MultiPolygon geometry? Holes are respected (even-odd rule). */
export function pointInGeometry(pt, geometry) {
  if (!geometry) return false;
  const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
  for (const poly of polys) {
    let inside = false;
    for (const ring of poly) if (inRing(pt, ring)) inside = !inside;
    if (inside) return true;
  }
  return false;
}

/**
 * Build a fast lookup: given features, return a function (lon, lat) -> feature or null.
 * Bounding boxes are checked first so most features are skipped quickly.
 */
export function makeLocator(features) {
  const items = features.filter((f) => f.geometry).map((f) => ({ f, b: bbox(f.geometry) }));
  return (lon, lat) => {
    for (const { f, b } of items) {
      if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
      if (pointInGeometry([lon, lat], f.geometry)) return f;
    }
    return null;
  };
}

/**
 * Like makeLocator, but if the point is not inside any feature (e.g. a coastal town
 * whose dot sits just offshore after simplification), return the nearest feature
 * within maxDeg degrees, measured to its vertices.
 */
export function makeNearestLocator(features, maxDeg = 0.1) {
  const exact = makeLocator(features);
  const items = features.filter((f) => f.geometry).map((f) => ({ f, b: bbox(f.geometry) }));
  return (lon, lat) => {
    const hit = exact(lon, lat);
    if (hit) return { feature: hit, exact: true };
    let best = null;
    let bestD = maxDeg * maxDeg;
    for (const { f, b } of items) {
      if (lon < b[0] - maxDeg || lon > b[2] + maxDeg || lat < b[1] - maxDeg || lat > b[3] + maxDeg) continue;
      const walk = (c) => {
        if (typeof c[0] === 'number') {
          const d = (c[0] - lon) ** 2 + (c[1] - lat) ** 2;
          if (d < bestD) { bestD = d; best = f; }
        } else c.forEach(walk);
      };
      walk(f.geometry.coordinates);
    }
    return best ? { feature: best, exact: false } : null;
  };
}

// ---------- ring direction for d3 ----------
// d3-geo draws on a sphere and needs each polygon's outer ring to run clockwise.
// A ring that runs the other way means "the whole world EXCEPT this shape", which
// paints over everything. This flips any polygon d3 would see as bigger than a
// hemisphere (no real country is).
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { geoArea } = require('d3-geo');

export function fixWindingForD3(feature) {
  const g = feature.geometry;
  if (!g) return feature;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  for (const poly of polys) {
    if (geoArea({ type: 'Polygon', coordinates: poly }) > 2 * Math.PI) {
      for (const ring of poly) ring.reverse();
    }
  }
  return feature;
}
