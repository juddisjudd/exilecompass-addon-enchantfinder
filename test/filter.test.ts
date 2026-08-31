import { describe, expect, test } from 'bun:test';
import { buildMatcher, formatValue, recipeCost, sortEntries } from '../src/filter';
import type { AnointEntry } from '../src/data';

const entries: AnointEntry[] = [
  { name: 'Whispers of Doom', recipe: [13, 13, 13], stats: ['you can apply an additional Curse'] },
  { name: 'Acceleration', recipe: [8, 5, 6], stats: ['3% increased Movement Speed', '10% increased Skill Speed'] },
  { name: 'Charisma', recipe: [11, 12, 13], stats: ['+12% to all Elemental Resistances'] },
];

describe('buildMatcher', () => {
  test('empty query matches everything', () => {
    const m = buildMatcher('   ');
    expect(entries.filter(m)).toHaveLength(3);
  });

  test('terms are ANDed across name and stats, case-insensitive', () => {
    expect(entries.filter(buildMatcher('speed'))).toHaveLength(1);
    expect(entries.filter(buildMatcher('movement skill'))).toHaveLength(1);
    expect(entries.filter(buildMatcher('CURSE'))).toHaveLength(1);
    expect(entries.filter(buildMatcher('movement curse'))).toHaveLength(0);
  });

  test('special characters are literal in term mode', () => {
    expect(entries.filter(buildMatcher('+12%'))).toHaveLength(1);
  });

  test('slash-wrapped queries are regex', () => {
    expect(entries.filter(buildMatcher('/mo(vem|nste)r?/'))).toHaveLength(1);
    expect(entries.filter(buildMatcher('/additional curse|elemental/'))).toHaveLength(2);
  });

  test('an invalid regex matches nothing instead of throwing', () => {
    expect(entries.filter(buildMatcher('/+broken(/'))).toHaveLength(0);
  });
});

describe('recipeCost', () => {
  const prices = new Map<number, number>([
    [5, 1],
    [6, 2],
    [8, 4],
    [13, 100],
  ]);
  const lookup = (i: number) => prices.get(i);

  test('sums components', () => {
    expect(recipeCost(entries[1], lookup)).toBe(7);
    expect(recipeCost(entries[0], lookup)).toBe(300);
  });

  test('any unpriced component makes the whole recipe unpriced', () => {
    expect(recipeCost(entries[2], lookup)).toBeUndefined();
  });
});

describe('sortEntries', () => {
  const prices = new Map<number, number>([
    [5, 1],
    [6, 2],
    [8, 4],
    [13, 100],
  ]);
  const lookup = (i: number) => prices.get(i);

  test('name sort is alphabetical', () => {
    expect(sortEntries(entries, 'name', lookup).map((e) => e.name)).toEqual([
      'Acceleration',
      'Charisma',
      'Whispers of Doom',
    ]);
  });

  test('cheap sort puts unpriced entries last', () => {
    expect(sortEntries(entries, 'cheap', lookup).map((e) => e.name)).toEqual([
      'Acceleration',
      'Whispers of Doom',
      'Charisma',
    ]);
  });

  test('pricey sort reverses only the priced entries', () => {
    expect(sortEntries(entries, 'pricey', lookup).map((e) => e.name)).toEqual([
      'Whispers of Doom',
      'Acceleration',
      'Charisma',
    ]);
  });

  test('does not mutate its input', () => {
    const before = entries.map((e) => e.name);
    sortEntries(entries, 'cheap', lookup);
    expect(entries.map((e) => e.name)).toEqual(before);
  });
});

describe('formatValue', () => {
  test('rounds by magnitude', () => {
    expect(formatValue(1234.5)).toBe('1,235');
    expect(formatValue(123.4)).toBe('123');
    expect(formatValue(12.34)).toBe('12.3');
    expect(formatValue(1.234)).toBe('1.23');
    expect(formatValue(0.1234)).toBe('0.12');
    expect(formatValue(Number.NaN)).toBe('—');
  });
});
