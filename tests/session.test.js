// Tests for the game session (accepting answers, give up) and population formatting.

import { describe, it, expect } from 'vitest';
import { GameSession } from '../src/game/session.js';
import { cityRadius } from '../src/game/city-size.js';
import { isCompleteCommand } from '../src/game/commands.js';
import { formatPopulation, roundedPopulation } from '../src/ui/format.js';

const darfurN = { id: 'dn', names: ['شمال دارفور', 'North Darfur'], population: 2 };
const kordofanN = { id: 'kn', names: ['شمال كردفان', 'North Kordofan'], population: 1 };
const khartoum = { id: 'kh', names: ['الخرطوم', 'Khartoum'], population: 9 };

describe('GameSession: finite game (countries, capitals, subdivisions)', () => {
  it('accepts a complete, unambiguous answer while typing (no Enter needed)', () => {
    const s = new GameSession({ entries: [darfurN, kordofanN, khartoum] });
    expect(s.submit('الخرطو').status).toBe('wait');
    expect(s.submit('الخرطوم').status).toBe('correct');
    expect(s.count).toBe(1);
  });
  it('waits while the text could still become another answer, Enter accepts', () => {
    const s = new GameSession({ entries: [darfurN, kordofanN, khartoum] });
    expect(s.submit('شمال').status).toBe('wait');
    expect(s.submit('شمال', { final: true }).status).toBe('wrong'); // "شمال" alone is not a name
    expect(s.submit('شمال دارفور').status).toBe('correct');
  });
  it('reports "already" on Enter, never counts twice', () => {
    const s = new GameSession({ entries: [khartoum, darfurN] });
    s.submit('Khartoum', { final: true });
    expect(s.submit('الخرطوم', { final: true }).status).toBe('already');
    expect(s.count).toBe(1);
  });
  it('emits found / complete events', () => {
    const s = new GameSession({ entries: [khartoum] });
    const events = [];
    s.on('found', ({ entry }) => events.push(['found', entry.id])).on('complete', () => events.push(['complete']));
    s.submit('khartoum');
    expect(events).toEqual([['found', 'kh'], ['complete']]);
    expect(s.complete).toBe(true);
  });
  it('give up reveals exactly the missing answers', () => {
    const s = new GameSession({ entries: [darfurN, kordofanN, khartoum] });
    s.submit('Khartoum', { final: true });
    let revealed = [];
    s.on('reveal', ({ entries }) => { revealed = entries.map((e) => e.id); });
    s.giveUp();
    expect(revealed.sort()).toEqual(['dn', 'kn']);
    expect(s.count).toBe(1); // revealed answers do not count as found
    expect(s.submit('شمال دارفور', { final: true }).status).toBe('wait'); // game is over
  });
  it('reset starts again', () => {
    const s = new GameSession({ entries: [khartoum] });
    s.submit('Khartoum', { final: true });
    s.reset();
    expect(s.count).toBe(0);
    expect(s.submit('Khartoum', { final: true }).status).toBe('correct');
  });
});

describe('GameSession: cities game (endless)', () => {
  it('needs Enter, has no total and no give-up', () => {
    const s = new GameSession({ entries: [khartoum], endless: true });
    expect(s.submit('الخرطوم').status).toBe('wait');
    expect(s.submit('الخرطوم', { final: true }).status).toBe('correct');
    expect(s.total).toBe(null);
    s.giveUp();
    expect(s.gaveUp).toBe(false);
  });
});

describe('all cities of one name (master account)', () => {
  const city = (id, name, country, population) => ({ id, names: [name], population, group: country, country });
  const make = () => new GameSession({
    entries: [city('a', 'Springfield', 'US', 100), city('b', 'Springfield', 'US', 300), city('c', 'Springfield', 'CA', 200), city('d', 'Boston', 'US', 5)],
    qualifiers: [{ id: 'CA', names: ['Canada'] }, { id: 'US', names: ['USA'] }],
    endless: true,
  });
  it('is off unless switched on', () => {
    const s = make();
    s.submit('Springfield', { final: true });
    expect(s.foundIds()).toEqual(['b']);
  });
  it('finds every city of that name at once, largest first, and only on Enter', () => {
    const s = make();
    s.withNamesakes = true;
    const seen = [];
    s.on('found-many', ({ entries }) => seen.push(entries.map((e) => e.id).join()));
    expect(s.submit('Springfield').status).toBe('wait');
    expect(s.submit('springfield', { final: true })).toMatchObject({ status: 'correct', count: 3 });
    expect(seen).toEqual(['b,c,a']);
    expect(s.submit('Springfield', { final: true }).status).toBe('already');
    expect(s.submit('Boston', { final: true })).toMatchObject({ status: 'correct', count: 1 });
  });
  it('adds only the missing ones, and respects the country', () => {
    const s = make();
    s.submit('Springfield', { final: true });
    s.withNamesakes = true;
    expect(s.submit('Springfield, Canada', { final: true }).count).toBe(1);
    expect(s.submit('Springfield', { final: true }).count).toBe(1);
    expect(s.count).toBe(3);
  });
  it('does nothing in the other games', () => {
    const s = new GameSession({ entries: [khartoum, darfurN] });
    s.withNamesakes = true;
    expect(s.submit('Khartoum', { final: true })).toEqual({ status: 'correct', entry: khartoum });
  });
});

describe('city dots', () => {
  it('grow slightly with the population, within limits', () => {
    const sizes = [0, null, 500, 1000, 50_000, 1_000_000, 20_000_000].map(cityRadius);
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    expect(sizes[0]).toBe(sizes[2]);
    expect(cityRadius(1_000_000)).toBeGreaterThan(cityRadius(100_000));
    expect(Math.max(...sizes) / Math.min(...sizes)).toBeLessThan(2.5);
  });
});

describe('cities found per country', () => {
  it('counts found answers by country, without revealed ones', () => {
    const city = (id, country) => ({ id, country, names: [id], population: 1 });
    const s = new GameSession({ entries: [city('riyadh', 'SA'), city('jeddah', 'SA'), city('cairo', 'EG')], endless: true });
    expect(s.countByCountry().size).toBe(0);
    for (const name of ['riyadh', 'cairo', 'jeddah']) s.submit(name, { final: true });
    expect([...s.countByCountry()]).toEqual([['SA', 2], ['EG', 1]]);
    s.reset();
    expect(s.countByCountry().size).toBe(0);
    const finite = new GameSession({ entries: [city('riyadh', 'SA'), city('cairo', 'EG')] });
    finite.submit('riyadh', { final: true });
    finite.giveUp();
    expect([...finite.countByCountry()]).toEqual([['SA', 1]]);
  });
});

describe('the /complete command', () => {
  it('is recognised only when typed in full', () => {
    expect(isCompleteCommand('/complete')).toBe(true);
    expect(isCompleteCommand('  /Complete ')).toBe(true);
    for (const text of ['', '/', '/complet', 'complete', '/complete x']) expect(isCompleteCommand(text)).toBe(false);
  });
  it('counts every missing answer as found and completes a finite game once', () => {
    const s = new GameSession({ entries: [darfurN, kordofanN, khartoum] });
    s.submit('Khartoum', { final: true });
    const events = [];
    s.on('found', () => events.push('found'))
      .on('fill', ({ entries }) => events.push(entries.map((e) => e.id).join()))
      .on('complete', () => events.push('complete'));
    s.fillAll();
    s.fillAll(); // a second time changes nothing
    expect(events).toEqual(['dn,kn', 'complete']);
    expect(s.count).toBe(3);
    expect([...s.found.values()].some((f) => f.revealed)).toBe(false);
  });
  it('fills the cities game without ending it', () => {
    const s = new GameSession({ entries: [darfurN, khartoum], endless: true });
    let completed = false;
    s.on('complete', () => { completed = true; });
    s.fillAll();
    expect([s.count, s.filled, completed]).toEqual([2, true, false]);
    s.reset();
    expect([s.count, s.filled]).toEqual([0, false]);
  });
  it('does nothing after giving up', () => {
    const s = new GameSession({ entries: [darfurN, khartoum] });
    s.giveUp();
    s.fillAll();
    expect(s.count).toBe(0);
  });
});

describe('population formatting (Arabic, the default language)', () => {
  it('formats millions with Arabic digits and decimal comma', () => {
    expect(roundedPopulation(8_520_000)).toBe('٨٫٥ مليون');
    expect(roundedPopulation(36_800_000)).toBe('٣٧ مليون');
    expect(roundedPopulation(5_000_000)).toBe('٥ ملايين');
  });
  it('formats thousands', () => {
    expect(roundedPopulation(73_400)).toBe('٧٣ ألف');
    expect(roundedPopulation(5_000)).toBe('٥ آلاف');
    expect(roundedPopulation(430_000)).toBe('٤٣٠ ألف');
  });
  it('builds the full line with the year', () => {
    expect(formatPopulation({ population: 8_520_000, populationYear: 2023 })).toBe('السكان: ٨٫٥ مليون (٢٠٢٣)');
  });
  it('marks approximate figures and leaves out a missing year', () => {
    expect(formatPopulation({ population: 2_200, populationApprox: true })).toBe('السكان: حوالي ٢٫٢ ألف');
  });
  it('shows nothing when there is no figure', () => {
    expect(formatPopulation({ population: null })).toBe('');
  });
});
