// The size of a city's dot: a little bigger for bigger cities.

const SMALLEST = 2.2; // radius in pixels: about 1,000 people, or an unknown population
const BIGGEST = 5;
const STEP = 0.65;    // how much the radius grows each time the population is ten times larger

export function cityRadius(population) {
  if (!population) return SMALLEST;
  return Math.min(BIGGEST, Math.max(SMALLEST, SMALLEST + STEP * Math.log10(population / 1000)));
}
