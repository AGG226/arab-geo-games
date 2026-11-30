// The globe: an orthographic (3-D looking) world map drawn on a <canvas>.
//
//   const globe = new Globe(canvasElement);
//   globe.setWorld(await loadWorld());
//   globe.setHighlight('SA', THEME.found);     // colour a country (or subdivision) by id
//   globe.flyTo(someFeature);                  // smooth animated move + zoom to fit it
//
// The player can drag to rotate, use the mouse wheel / trackpad or pinch to zoom, and
// double-click / double-tap to zoom in. Drawing happens only when something changed.

import { geoOrthographic, geoPath, geoInterpolate, geoDistance, geoBounds, geoCentroid, geoContains } from 'd3-geo';
import { THEME } from '../theme.js';
import { makeLOD } from './lod.js';

const DEG = 180 / Math.PI;
const MIN_ZOOM = 0.8;   // a bit smaller than the screen
const MAX_ZOOM = 400;   // enough to see a small island of Bahrain or Comoros up close

export class Globe {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} [options]
   * @param {[number, number]} [options.center]  starting [longitude, latitude]
   * @param {number} [options.zoom]              starting zoom (1 = whole globe fits)
   */
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.projection = geoOrthographic().precision(0.4);
    this.path = geoPath(this.projection, this.ctx);

    // View state: the point in the middle of the screen, and the zoom level.
    this.center = options.center || [25, 24]; // the Arab world
    this.zoom = options.zoom || 1;

    // What to draw
    this.world = null;               // { lod } built from loadWorld()
    this.subdivisions = new Map();   // countryId -> { lod } built from loadSubdivisions()
    this.lakes = null;               // { lod } the large lakes, part of setWorld()
    this.lines = null;               // { lod } more lines inside countries, see setLines()
    this.highlights = new Map();     // feature id -> colour
    this.points = [];                // [{ lon, lat, color, radius, label }]
    this.locked = false;             // true: the view does not move at all, see setLocked()
    this.evenLand = false;           // true: the Arab world is drawn like the rest (world game)

    this.animation = null;           // the running fly-to, if any
    this.needsDraw = false;
    this.interactions = 0;           // counts drags/zooms by the player (see showBriefly)
    // Called with (pick, { x, y }) when the mouse hovers over the globe (or a finger taps
    // it), and with (null) when it leaves or starts dragging. See pickAt() for `pick`.
    this.onHover = null;
    // Parts of the screen covered by the page (input bar, answer list). The globe is
    // centred in the remaining free area, and places are fitted inside it.
    this.insets = { top: 0, right: 0, bottom: 0, left: 0 };

    this.#listen();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  // ---------------------------------------------------------------- data in

  /** The world map from loadWorld(). */
  setWorld(world) {
    this.world = { lod: makeLOD(world.topology, world.objectName) };
    this.lakes = world.lakes && { lod: makeLOD(world.lakes.topology, world.lakes.objectName) };
    this.redraw();
  }

  /** Show one country's subdivisions (from loadSubdivisions()). */
  addSubdivisions(countryId, subs) {
    this.subdivisions.set(countryId, { lod: makeLOD(subs.topology, subs.objectName) });
    this.redraw();
  }

  clearSubdivisions() {
    this.subdivisions.clear();
    this.redraw();
  }

  /** Show a layer of lines inside countries (from loadWorldSubdivisionLines()), or hide it (null). */
  setLines(layer) {
    this.lines = layer && { lod: makeLOD(layer.topology, layer.objectName) };
    this.redraw();
  }

  /** Colour a country or subdivision (by its id), e.g. setHighlight('MA', THEME.found). */
  setHighlight(id, color) {
    this.highlights.set(id, color);
    this.redraw();
  }

  clearHighlights() {
    this.highlights.clear();
    this.redraw();
  }

  /** Dots on the map: [{ lon, lat, color, radius (px), label }]. Replaces the old list. */
  setPoints(points) {
    this.points = points;
    this.redraw();
  }

  // ---------------------------------------------------------------- view

  /** Ask for a redraw on the next animation frame (several calls = one draw). */
  redraw() {
    if (this.needsDraw) return;
    this.needsDraw = true;
    requestAnimationFrame(() => {
      this.needsDraw = false;
      this.#draw();
    });
  }

  /** Match the canvas resolution to its size on screen (sharp on high-DPI phones). */
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { clientWidth: w, clientHeight: h } = this.canvas;
    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    const free = this.#freeArea();
    this.radius = Math.min(free.w, free.h) * 0.45; // globe radius at zoom 1
    this.redraw();
  }

  /**
   * Tell the globe which parts of the screen the page covers, in CSS pixels:
   * { top, right, bottom, left }. Missing sides stay as they were.
   */
  setInsets(insets) {
    this.insets = { ...this.insets, ...insets };
    this.resize();
  }

  /** The screen area not covered by the page: { x0, y0, w, h, cx, cy }. */
  #freeArea() {
    const { top, right, bottom, left } = this.insets;
    const w = Math.max(this.width - left - right, 100);
    const h = Math.max(this.height - top - bottom, 100);
    return { x0: left, y0: top, w, h, cx: left + w / 2, cy: top + h / 2 };
  }

  /** Point the projection at the current view. */
  #applyView() {
    const free = this.#freeArea();
    this.projection
      .rotate([-this.center[0], -this.center[1]])
      .scale(this.radius * this.zoom)
      .translate([free.cx, free.cy])
      .clipExtent([[-2, -2], [this.width + 2, this.height + 2]]);
  }

  /**
   * How far from the view centre (as an angle on the globe, in radians) anything
   * can still be visible. Used to skip drawing what is off-screen when zoomed in.
   */
  #visibleAngle() {
    const { cx, cy } = this.#freeArea();
    const farthest = Math.max(Math.hypot(cx, cy), Math.hypot(this.width - cx, cy),
      Math.hypot(cx, this.height - cy), Math.hypot(this.width - cx, this.height - cy));
    const r = this.radius * this.zoom;
    return farthest >= r ? Math.PI / 2 : Math.asin(farthest / r);
  }

  /** Is the point [lon, lat] on the visible side of the globe and inside the free area? */
  isVisible(point, margin = 20) {
    if (geoDistance(point, this.center) > Math.PI / 2 - 0.05) return false;
    this.#applyView();
    const xy = this.projection(point);
    const f = this.#freeArea();
    return Boolean(xy) && xy[0] > f.x0 + margin && xy[0] < f.x0 + f.w - margin
      && xy[1] > f.y0 + margin && xy[1] < f.y0 + f.h - margin;
  }

  /**
   * If a place is not on screen, fly to it, pause so the player sees it, then fly back.
   * (Spec: "If the place is on the far side of the globe, rotate to show it briefly.")
   * @param {object|[number, number]} target  a feature or a [lon, lat] point
   */
  async showBriefly(target, { pause = 1200 } = {}) {
    if (this.locked) return;
    const point = Array.isArray(target) ? target : this.#fit(target, 40).center;
    if (this.isVisible(point)) return;
    // Several answers in quick succession share one "home" view to return to,
    // unless the player has moved the globe since.
    if (!this.briefHome || this.briefHome.interactions !== this.interactions) {
      this.briefHome = { center: this.center, zoom: this.zoom, interactions: this.interactions };
    }
    const token = (this.briefToken = (this.briefToken || 0) + 1);
    // Stay at the current zoom, unless that is too close to show the place's shape
    const zoom = Array.isArray(target) ? this.zoom : Math.min(this.zoom, this.#fit(target, 60).zoom);
    await this.#animateTo(point, zoom);
    await new Promise((r) => setTimeout(r, pause));
    if (token !== this.briefToken) return; // a newer answer is being shown; it will fly back
    const home = this.briefHome;
    this.briefHome = null;
    // Go back only if the player has not moved the globe in the meantime
    if (home.interactions === this.interactions && !this.animation) await this.#animateTo(home.center, home.zoom);
  }

  /** Is a feature possibly on screen? (cheap test using its centre and size) */
  #mayBeVisible(f, maxAngle) {
    return geoDistance(f.cull.center, this.center) - f.cull.radius < maxAngle;
  }

  // ---------------------------------------------------------------- drawing

  #draw() {
    const started = performance.now();
    this.#drawLayers();
    this.lastDrawMs = performance.now() - started; // shown by the demo page's speed readout
  }

  #drawLayers() {
    const { ctx, path } = this;
    this.#applyView();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // 1. Space (and ocean): black
    ctx.fillStyle = THEME.background;
    ctx.fillRect(0, 0, this.width, this.height);
    if (!this.world) return;

    const maxAngle = this.#visibleAngle();
    const pixelsPerRadian = this.radius * this.zoom;
    const world = this.#level(this.world, pixelsPerRadian);

    // 2. Land, country by country
    for (const f of world.features) {
      if (!this.#mayBeVisible(f, maxAngle)) continue;
      ctx.beginPath();
      path(f);
      ctx.fillStyle = this.highlights.get(f.properties.id)
        || (f.properties.arab || this.evenLand ? THEME.landArab : THEME.landOther);
      ctx.fill();
    }

    // 3. Subdivisions: highlighted ones get their colour, then the lines between them
    for (const layer of this.subdivisions.values()) {
      const subs = this.#level(layer, pixelsPerRadian);
      // Skip a country whose subdivisions are all off-screen (big saving when zoomed in)
      if (!subs.features.some((f) => this.#mayBeVisible(f, maxAngle))) continue;
      const byColor = new Map(); // one shape per colour: much faster than filling each on its own
      let plain = 0;
      for (const f of subs.features) {
        const color = this.highlights.get(f.properties.id);
        if (!color) { plain++; continue; }
        if (!this.#mayBeVisible(f, maxAngle)) continue;
        if (!byColor.has(color)) byColor.set(color, []);
        byColor.get(color).push(f);
      }
      for (const [color, list] of byColor) {
        ctx.beginPath();
        for (const f of list) path(f);
        ctx.fillStyle = color;
        ctx.fill();
      }
      if (!plain) continue; // all coloured: the dark outlines (below) replace the grey lines
      ctx.beginPath();
      path(subs.borders);
      ctx.lineWidth = THEME.subBorderWidth;
      ctx.strokeStyle = THEME.subBorder;
      ctx.stroke();
    }

    // ... and the subdivision lines of the world cities game
    if (this.lines) {
      ctx.beginPath();
      for (const f of this.#level(this.lines, pixelsPerRadian).features) {
        if (this.#mayBeVisible(f, maxAngle)) path(f);
      }
      ctx.lineWidth = THEME.subBorderWidth;
      ctx.strokeStyle = THEME.subBorder;
      ctx.stroke();
    }

    // ... then the lakes, black like the sea, under the borders between countries
    if (this.lakes) {
      ctx.fillStyle = THEME.background;
      ctx.beginPath();
      for (const f of this.#level(this.lakes, pixelsPerRadian).features) {
        if (this.#mayBeVisible(f, maxAngle)) path(f);
      }
      ctx.fill();
    }

    // 4. Borders between countries
    ctx.beginPath();
    path(world.borders);
    ctx.lineWidth = THEME.borderWidth;
    ctx.strokeStyle = THEME.border;
    ctx.stroke();

    // 5. Dark outlines around the coloured places, so neighbours that are both coloured
    //    can be told apart. All in one path, so shared lines are not drawn twice.
    if (this.highlights.size) {
      ctx.strokeStyle = THEME.foundBorder;
      ctx.lineJoin = 'round';
      const isColoured = (f) => this.highlights.has(f.properties.id);
      const outline = (features, width) => {
        ctx.beginPath();
        for (const f of features) if (this.#mayBeVisible(f, maxAngle)) path(f);
        ctx.lineWidth = width;
        ctx.stroke();
      };
      const subWidth = Math.min(THEME.foundBorderWidth,
        Math.max(THEME.foundSubBorderMinWidth, THEME.foundBorderWidth * (pixelsPerRadian / 1500)));
      const subs = [];
      const fullCountries = new Set(); // every subdivision coloured: the country gets a heavier outline
      for (const [countryId, layer] of this.subdivisions) {
        const { features } = this.#level(layer, pixelsPerRadian);
        const coloured = features.filter(isColoured);
        if (coloured.length === features.length) fullCountries.add(countryId);
        subs.push(...coloured);
      }
      outline(subs, subWidth);
      outline(world.features.filter((f) => isColoured(f) || fullCountries.has(f.properties.id)), THEME.foundBorderWidth);
    }

    // 6. The globe's outline
    ctx.beginPath();
    path({ type: 'Sphere' });
    ctx.lineWidth = 1;
    ctx.strokeStyle = THEME.rim;
    ctx.stroke();

    // 7. Dots (cities, capitals) on the visible side of the globe, then their labels
    this.#drawPoints();
  }

  /** A layer's shapes at the detail level for this size, with culling info added once. */
  #level(layer, pixelsPerRadian) {
    const shapes = layer.lod(pixelsPerRadian);
    if (!shapes.culled) {
      shapes.features.forEach(addCullingInfo);
      shapes.culled = true;
    }
    return shapes;
  }

  /**
   * Where a dot is on screen: a function (point) -> [x, y], or null on the far side of the
   * globe. The same result as this.projection, but much faster, because there can be
   * 200,000 dots. Each dot remembers its direction from the centre of the globe.
   */
  #dotPlacer() {
    const [cx, cy] = this.projection.translate();
    const r = this.radius * this.zoom;
    const front = direction(this.center);                          // towards the player
    const right = direction([this.center[0] + 90, 0]);             // to the right on screen
    const up = direction([this.center[0], this.center[1] + 90]);   // upwards on screen
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    return (p) => {
      const d = (p.direction ??= direction([p.lon, p.lat]));
      if (dot(d, front) < 0.01) return null;
      return [cx + r * dot(d, right), cy - r * dot(d, up)];
    };
  }

  #drawPoints() {
    const { ctx } = this;
    const visible = [];
    const place = this.#dotPlacer();
    // Tens of thousands of dots: one per 2×2 pixels looks the same and draws much faster
    const cols = (this.width + 20) >> 1;
    const taken = this.points.length > 5000 ? new Uint8Array((cols + 1) * (((this.height + 20) >> 1) + 1)) : null;
    for (const p of this.points) {
      const xy = place(p);
      if (!xy || xy[0] < -10 || xy[1] < -10 || xy[0] > this.width + 10 || xy[1] > this.height + 10) continue;
      if (taken) {
        const cell = ((xy[1] + 10) >> 1) * cols + ((xy[0] + 10) >> 1);
        const size = Math.round((p.radius || 3) * 20);
        if (taken[cell] >= size) continue; // (a bigger dot still goes on top of a smaller one)
        taken[cell] = size;
      }
      visible.push([p, xy]);
    }
    // Draw all dots of one colour as a single shape: thousands of city dots stay fast.
    const byColor = new Map();
    for (const item of visible) {
      const color = item[0].color || THEME.found;
      if (!byColor.has(color)) byColor.set(color, []);
      byColor.get(color).push(item);
    }
    ctx.lineWidth = 2; // half of it is covered by the dot
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
    for (const [color, items] of byColor) {
      ctx.beginPath();
      for (const [p, [x, y]] of items) {
        const r = p.radius || 3;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, 2 * Math.PI);
      }
      // Outlines first: where dots overlap, a dot is never darkened by its neighbours' outlines
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fill();
    }
    // Labels: placed to the right of the dot (whatever the page direction), and skipped
    // when they would overlap a label already placed; zooming in makes room for them.
    ctx.font = '600 13px Cairo, system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.direction = 'ltr';
    ctx.lineJoin = 'round';
    if (!visible.some(([p]) => p.label)) return;
    const placed = []; // boxes of labels drawn so far
    const dots = visible.map(([p, [x, y]]) => [x - (p.radius || 3), y - (p.radius || 3), x + (p.radius || 3), y + (p.radius || 3)]);
    const overlaps = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    // Newest points last in the list, so place their labels first
    for (const [p, [x, y]] of [...visible].reverse()) {
      if (!p.label) continue;
      const tx = x + (p.radius || 3) + 4;
      const box = [tx - 2, y - 9, tx + ctx.measureText(p.label).width + 2, y + 9];
      if (placed.some((b) => overlaps(b, box)) || dots.some((d) => overlaps(d, box))) continue;
      placed.push(box);
      ctx.lineWidth = 3;
      ctx.strokeStyle = THEME.labelHalo;
      ctx.strokeText(p.label, tx, y);
      ctx.fillStyle = THEME.label;
      ctx.fillText(p.label, tx, y);
    }
  }

  // ---------------------------------------------------------------- moving the view

  /** Hold the globe still: no flying to answers, dragging or zooming until unlocked. */
  setLocked(locked) {
    this.locked = locked;
    this.canvas.classList.toggle('locked', locked);
    if (!locked) return;
    this.briefToken = (this.briefToken || 0) + 1; // a "show it briefly" trip does not fly back later
    this.briefHome = null;
    this.#stopAnimation();
  }

  /** Rotate so the globe moves with the pointer: dx, dy in CSS pixels. */
  #rotateBy(dx, dy) {
    if (this.locked) return;
    const degPerPixel = DEG / (this.radius * this.zoom);
    this.center = [
      wrapLon(this.center[0] - dx * degPerPixel),
      clamp(this.center[1] + dy * degPerPixel, -85, 85),
    ];
    this.redraw();
  }

  /** Zoom by a factor, keeping the map point under (x, y) where it is on screen. */
  #zoomAround(factor, x, y) {
    if (this.locked) return;
    this.#applyView();
    const before = this.projection.invert([x, y]);
    this.zoom = clamp(this.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    this.#applyView();
    const after = this.projection.invert([x, y]);
    // Only adjust when the point is on the globe (not in space around it)
    if (before && after && geoDistance(before, this.center) < 1.4 && !Number.isNaN(after[0])) {
      this.center = [wrapLon(this.center[0] + before[0] - after[0]), clamp(this.center[1] + before[1] - after[1], -85, 85)];
    }
    this.redraw();
  }

  /**
   * Smoothly move and zoom so a place fills the screen.
   * @param {object|[number, number]} target  a GeoJSON feature / FeatureCollection,
   *        or a [lon, lat] point (then pass options.zoom)
   * @param {object} [options]
   * @param {number} [options.duration]  milliseconds (default: depends on distance)
   * @param {number} [options.padding]   screen pixels kept free around the place
   * @param {number} [options.zoom]      zoom for a point target
   * @param {number} [options.maxZoom]   do not zoom in further than this
   * @returns {Promise<void>} resolves when the animation ends (or is interrupted)
   */
  flyTo(target, options = {}) {
    if (this.locked) return Promise.resolve();
    const { center: toCenter, zoom: fitZoom } = Array.isArray(target)
      ? { center: target, zoom: options.zoom ?? this.zoom }
      : this.#fit(target, options.padding ?? 40);
    const toZoom = clamp(Math.min(fitZoom, options.maxZoom ?? MAX_ZOOM), MIN_ZOOM, MAX_ZOOM);
    return this.#animateTo(toCenter, toZoom, options.duration);
  }

  /** The centre and zoom that make a feature fill the screen. */
  #fit(target, padding) {
    const [[w, s], [e, n]] = geoBounds(target);
    const east = e < w ? e + 360 : e; // crosses the 180° line
    const center = [wrapLon((w + east) / 2), (s + n) / 2];
    // Measure the feature at zoom 1 when centred, then scale to fit the screen.
    const p = geoOrthographic().rotate([-center[0], -center[1]]).scale(this.radius).translate([0, 0]);
    const [[x0, y0], [x1, y1]] = geoPath(p).bounds(target);
    const free = this.#freeArea();
    const availW = Math.max(free.w - 2 * padding, 50);
    const availH = Math.max(free.h - 2 * padding, 50);
    const zoom = Math.min(availW / Math.max(x1 - x0, 1e-6), availH / Math.max(y1 - y0, 1e-6));
    return { center, zoom };
  }

  #animateTo(toCenter, toZoom, duration) {
    this.#stopAnimation();
    const fromCenter = this.center;
    const fromZoom = this.zoom;
    const distance = geoDistance(fromCenter, toCenter); // radians
    const moveCenter = geoInterpolate(fromCenter, toCenter);

    // On a long trip, zoom out on the way (like a plane climbing) so the player sees
    // where we are going, then zoom back in: a curve in log-zoom space.
    const travelZoom = Math.min(fromZoom, toZoom, 1.6 / Math.max(Math.sin(distance), 0.05));
    const l0 = Math.log(fromZoom);
    const l1 = Math.log(toZoom);
    const lMid = 2 * Math.log(travelZoom) - (l0 + l1) / 2; // control point: the curve passes travelZoom at t = 0.5
    const zoomAt = (t) => Math.exp((1 - t) ** 2 * l0 + 2 * t * (1 - t) * Math.min(lMid, (l0 + l1) / 2) + t ** 2 * l1);

    const ms = Math.max(1, duration ?? clamp(700 + 900 * (distance / Math.PI) + 120 * Math.abs(l1 - l0), 500, 2200)); // (0 = at once)
    const start = performance.now();
    return new Promise((resolve) => {
      const step = (now) => {
        const t = clamp((now - start) / ms, 0, 1);
        const e = easeInOutCubic(t);
        this.center = moveCenter(e);
        this.zoom = zoomAt(e);
        this.#draw();
        if (t < 1 && this.animation) this.animation.frame = requestAnimationFrame(step);
        else { this.animation = null; resolve(); }
      };
      this.animation = { frame: requestAnimationFrame(step), resolve };
    });
  }

  #stopAnimation() {
    if (!this.animation) return;
    cancelAnimationFrame(this.animation.frame);
    const { resolve } = this.animation;
    this.animation = null;
    resolve();
  }

  /**
   * Turn the globe slowly by itself (menu pages). It pauses while the player drags or
   * zooms, and while a fly-to runs. spin(0) stops it.
   * @param {number} degreesPerSecond
   */
  spin(degreesPerSecond = 4) {
    cancelAnimationFrame(this.spinFrame);
    if (!degreesPerSecond) return;
    let last = performance.now();
    let lastInteraction = this.interactions;
    let pausedUntil = 0;
    const step = (now) => {
      const dt = now - last;
      last = now;
      if (this.interactions !== lastInteraction) { lastInteraction = this.interactions; pausedUntil = now + 4000; }
      if (now > pausedUntil && !this.animation) {
        this.center = [wrapLon(this.center[0] + (degreesPerSecond * dt) / 1000), this.center[1]];
        this.redraw();
      }
      this.spinFrame = requestAnimationFrame(step);
    };
    this.spinFrame = requestAnimationFrame(step);
  }

  /** The [longitude, latitude] at a screen position; null beside the globe. */
  lonLatAt(x, y) {
    this.#applyView();
    const [cx, cy] = this.projection.translate();
    if (Math.hypot(x - cx, y - cy) > this.radius * this.zoom) return null;
    const lonLat = this.projection.invert([x, y]);
    return lonLat && !Number.isNaN(lonLat[0]) ? lonLat : null;
  }

  /**
   * What is at screen position (x, y)? Dots win when within a few pixels; otherwise the
   * subdivision, then the country, under that point.
   * @returns {{ type: 'point', point } | { type: 'subdivision', id } | { type: 'country', id } | null}
   */
  pickAt(x, y, { pointRadius = 9 } = {}) {
    if (!this.world) return null;
    this.#applyView();
    // 1. The nearest dot within pointRadius pixels, on the visible side
    let best = null;
    let bestD = pointRadius * pointRadius;
    const place = this.#dotPlacer();
    for (const p of this.points) {
      const xy = place(p);
      if (!xy) continue;
      const d = (xy[0] - x) ** 2 + (xy[1] - y) ** 2;
      if (d < bestD) { bestD = d; best = p; }
    }
    if (best) return { type: 'point', point: best };

    // 2. The place under the pointer
    const lonLat = this.lonLatAt(x, y);
    if (!lonLat) return null;
    const pixelsPerRadian = this.radius * this.zoom;
    const near = (f) => geoDistance(f.cull.center, lonLat) <= f.cull.radius + 0.01;
    for (const layer of this.subdivisions.values()) {
      for (const f of this.#level(layer, pixelsPerRadian).features) {
        if (near(f) && geoContains(f, lonLat)) return { type: 'subdivision', id: f.properties.id };
      }
    }
    for (const f of this.#level(this.world, pixelsPerRadian).features) {
      if (near(f) && geoContains(f, lonLat)) return { type: 'country', id: f.properties.id };
    }
    return null;
  }

  // ---------------------------------------------------------------- input

  #listen() {
    const el = this.canvas;
    const pointers = new Map(); // pointerId -> { x, y }
    let pinchStart = null;      // { distance, zoom }
    let velocity = [0, 0];
    let lastMove = 0;
    let inertiaFrame = null;
    let lastTap = 0;
    let pressStart = null;      // where and when the last press began (to tell a tap from a drag)

    const local = (e) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    el.addEventListener('pointerdown', (e) => {
      this.interactions++;
      this.#stopAnimation();
      cancelAnimationFrame(inertiaFrame);
      try { el.setPointerCapture(e.pointerId); } catch { /* pointer already gone: nothing to capture */ }
      pointers.set(e.pointerId, local(e));
      pressStart = { ...local(e), time: performance.now(), id: e.pointerId };
      velocity = [0, 0];
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchStart = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.zoom };
      }
      // Double-tap (touch) zooms in, like double-click with a mouse
      if (e.pointerType === 'touch' && pointers.size === 1) {
        const now = performance.now();
        if (now - lastTap < 300) { const p = local(e); this.#zoomAround(2, p.x, p.y); }
        lastTap = now;
      }
    });

    // Hover (mouse only): report what is under the pointer, at most once per frame
    let hoverFrame = 0;
    const hover = (pos) => {
      if (!this.onHover) return;
      cancelAnimationFrame(hoverFrame);
      hoverFrame = requestAnimationFrame(() => this.onHover(pos ? this.pickAt(pos.x, pos.y) : null, pos));
    };
    el.addEventListener('pointerleave', () => hover(null));

    el.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) {
        if (e.pointerType === 'mouse') hover(local(e));
        return;
      }
      hover(null); // dragging: hide the card
      const prev = pointers.get(e.pointerId);
      const now = local(e);
      pointers.set(e.pointerId, now);
      if (pointers.size === 1) {
        const dx = now.x - prev.x;
        const dy = now.y - prev.y;
        this.#rotateBy(dx, dy);
        const t = performance.now();
        const dt = Math.max(t - lastMove, 1);
        velocity = [dx / dt, dy / dt]; // pixels per millisecond, for the glide after release
        lastMove = t;
      } else if (pointers.size === 2 && pinchStart) {
        const [a, b] = [...pointers.values()];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        const target = pinchStart.zoom * (distance / pinchStart.distance);
        this.#zoomAround(target / this.zoom, (a.x + b.x) / 2, (a.y + b.y) / 2);
      }
    });

    const release = (e) => {
      if (!pointers.has(e.pointerId)) return;
      const end = local(e);
      pointers.delete(e.pointerId);
      // A short tap without moving (touch or pen) shows the card for what was tapped
      if (e.pointerType !== 'mouse' && pressStart?.id === e.pointerId && this.onHover
          && Math.hypot(end.x - pressStart.x, end.y - pressStart.y) < 8 && performance.now() - pressStart.time < 400) {
        this.onHover(this.pickAt(end.x, end.y, { pointRadius: 16 }), end);
      }
      if (pointers.size < 2) pinchStart = null;
      // Glide a little after a quick drag, slowing down smoothly
      if (pointers.size === 0 && performance.now() - lastMove < 60 && !this.locked) {
        let [vx, vy] = velocity;
        let last = performance.now();
        const glide = (t) => {
          const dt = t - last;
          last = t;
          vx *= Math.pow(0.992, dt);
          vy *= Math.pow(0.992, dt);
          if (this.locked || Math.hypot(vx, vy) < 0.02) return;
          this.#rotateBy(vx * dt, vy * dt);
          inertiaFrame = requestAnimationFrame(glide);
        };
        inertiaFrame = requestAnimationFrame(glide);
      }
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);

    // Mouse wheel and trackpad (including pinch on a trackpad, which sends ctrl+wheel)
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.interactions++;
      this.#stopAnimation();
      const p = local(e);
      const speed = e.ctrlKey ? 0.01 : 0.0015;
      this.#zoomAround(Math.exp(-e.deltaY * speed), p.x, p.y);
    }, { passive: false });

    el.addEventListener('dblclick', (e) => {
      const p = local(e);
      this.#zoomAround(2, p.x, p.y);
    });
  }
}

// ---------------------------------------------------------------- helpers

/** Remember a feature's centre and angular size, so off-screen features can be skipped. */
function addCullingInfo(f) {
  const center = geoCentroid(f);
  let radius = 0;
  const walk = (c) => {
    if (typeof c[0] === 'number') radius = Math.max(radius, geoDistance(center, c));
    else c.forEach(walk);
  };
  if (f.geometry) walk(f.geometry.coordinates);
  f.cull = { center, radius };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrapLon = (lon) => ((((lon + 180) % 360) + 360) % 360) - 180;
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** A point on the globe as a direction [x, y, z] of length 1. */
function direction([lon, lat]) {
  const a = (lon * Math.PI) / 180;
  const b = (lat * Math.PI) / 180;
  return [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)];
}
