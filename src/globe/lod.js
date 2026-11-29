// Level of detail ("LOD") for map shapes.
//
// Drawing every point of every border on every frame is slow when zoomed out, and
// pointless: many points are closer together than one screen pixel. topojson-simplify
// ranks each point by how much it matters to the shape (the area of the triangle it
// forms with its neighbours, on the sphere). For a given zoom we keep only points that
// matter at that size. Each detail level is computed once and remembered.

import { geoArea } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import { presimplify, simplify, sphericalTriangleArea } from 'topojson-simplify';

/**
 * @param {object} topology    a TopoJSON topology
 * @param {string} objectName  the object inside it, e.g. "countries"
 * @returns {(pixelsPerRadian: number) => { features, borders }}
 *          call with the globe's current size (radius in pixels) to get shapes simplified
 *          just enough for that size
 */
export function makeLOD(topology, objectName) {
  const ranked = presimplify(topology, sphericalTriangleArea);
  const levels = new Map();

  return (pixelsPerRadian) => {
    // Round down to a power of two, so there are only a handful of levels to compute.
    const level = Math.max(0, Math.floor(Math.log2(pixelsPerRadian)));
    if (!levels.has(level)) {
      const pixelAngle = 1 / 2 ** level;               // one pixel, as an angle (radians)
      const minWeight = 0.5 * pixelAngle * pixelAngle; // drop points whose triangle is under ~half a pixel²
      const t = simplify(ranked, minWeight);
      const object = t.objects[objectName];
      levels.set(level, {
        features: feature(t, object).features.map(withoutFlippedParts),
        borders: mesh(t, object, (a, b) => a !== b),
      });
    }
    return levels.get(level);
  };
}

/**
 * A tiny island simplified to almost nothing can end up with its corners the other way
 * round, which on a globe means "everything EXCEPT the island". Such parts are left out
 * (at that size they are less than a pixel anyway).
 */
export function withoutFlippedParts(f) {
  const g = f.geometry;
  if (g?.type === 'Polygon') return geoArea(g) > 2 * Math.PI ? { ...f, geometry: { type: 'MultiPolygon', coordinates: [] } } : f;
  if (g?.type !== 'MultiPolygon') return f;
  const coordinates = g.coordinates.filter((c) => geoArea({ type: 'Polygon', coordinates: c }) <= 2 * Math.PI);
  return coordinates.length === g.coordinates.length ? f : { ...f, geometry: { ...g, coordinates } };
}
