// Demo page for the globe (globe-demo.html). Not part of the games; it exists to try
// out drawing, dragging, zooming, fly-to and highlighting, and to measure speed.

import { Globe } from './globe/globe.js';
import { THEME } from './theme.js';
import { loadWorld, loadCountries, loadSubdivisions, loadCities } from './data.js';

const globe = new Globe(document.getElementById('globe'));
window.globe = globe; // handy for trying things in the browser console
const [world, countries] = await Promise.all([loadWorld(), loadCountries()]);
globe.setWorld(world);

const byId = (id) => world.features.find((f) => f.properties.id === id); // full-detail shapes
// The Comoros are left out of the framing: they are far south and would push the view off-centre.
const arabWorld = { type: 'FeatureCollection', features: world.features.filter((f) => f.properties.arab && f.properties.id !== 'KM') };

// ---- fly-to buttons
const targets = [
  ['Arab world', () => arabWorld],
  ['Morocco', () => byId('MA')],
  ['Palestine', () => byId('PS')],
  ['Bahrain', () => byId('BH')],
  ['Comoros', () => byId('KM')],
  ['Far side: Mexico', () => byId('MEX')],
];
const flyRow = document.getElementById('fly');
for (const [name, get] of targets) {
  const b = document.createElement('button');
  b.textContent = name;
  b.onclick = () => globe.flyTo(get());
  flyRow.append(b);
}

// ---- toggles
function toggle(id, on, off) {
  const b = document.getElementById(id);
  b.onclick = async () => {
    const pressed = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(pressed));
    await (pressed ? on() : off());
  };
}

const sample = ['SA', 'EG', 'MA', 'PS', 'BH'];
toggle('hl',
  () => sample.forEach((id, i) => globe.setHighlight(id, i === 4 ? THEME.revealed : THEME.found)),
  () => sample.forEach((id) => globe.highlights.delete(id)) || globe.redraw());

toggle('subs',
  async () => {
    const all = await Promise.all(countries.map((c) => loadSubdivisions(c.id)));
    all.forEach((subs, i) => globe.addSubdivisions(countries[i].id, subs));
  },
  () => globe.clearSubdivisions());

let cityDots = [];
let capitalDots = [];
const updatePoints = () => globe.setPoints([...cityDots, ...capitalDots]);
toggle('cities',
  async () => {
    const lists = await Promise.all(countries.map((c) => loadCities(c.id)));
    cityDots = lists.flat().map((c) => ({ lon: c.lon, lat: c.lat, radius: 1.8, color: THEME.found }));
    updatePoints();
  },
  () => { cityDots = []; updatePoints(); });

toggle('caps',
  () => {
    capitalDots = countries.map((c) => ({ lon: c.capital.lon, lat: c.capital.lat, radius: 4, color: '#ffffff', label: c.capital.ar }));
    updatePoints();
  },
  () => { capitalDots = []; updatePoints(); });

// ---- speed readout: how long the last frame took to draw (in milliseconds)
const stats = document.getElementById('stats');
setInterval(() => {
  stats.textContent = `zoom ${globe.zoom.toFixed(2)} · centre ${globe.center.map((v) => v.toFixed(1)).join(', ')} · last draw ${(globe.lastDrawMs ?? 0).toFixed(1)} ms · ${globe.points.length} dots`;
}, 250);
