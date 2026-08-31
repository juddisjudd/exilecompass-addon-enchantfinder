import { describe, expect, test } from 'bun:test';
import { componentNames, displayPrice, resolveComponent, type PriceSheet } from '../src/ninja';

function sheet(byName: Record<string, number>, rates: Record<string, number> = {}): PriceSheet {
  const priced: PriceSheet['byName'] = {};
  for (const [name, value] of Object.entries(byName)) priced[name] = { value };
  return { league: 'Test', unit: 'divine', rates, fetchedAt: 0, byName: priced };
}

describe('componentNames', () => {
  test('poe1 oils are a single item', () => {
    expect(componentNames('poe1', 'Amber')).toEqual(['Amber Oil']);
  });

  test('poe2 emotions cover the three usable tiers, never Potent or Ancient', () => {
    expect(componentNames('poe2', 'Fear')).toEqual([
      'Diluted Liquid Fear',
      'Liquid Fear',
      'Concentrated Liquid Fear',
    ]);
  });
});

describe('resolveComponent', () => {
  test('poe1 matches the oil by exact name', () => {
    const s = sheet({ 'amber oil': 0.5, 'golden oil': 378 });
    expect(resolveComponent(s, 'poe1', 'Golden')?.value).toBe(378);
    expect(resolveComponent(s, 'poe1', 'Golden')?.itemName).toBe('Golden Oil');
  });

  test('poe2 picks the cheapest usable tier', () => {
    const s = sheet({
      'diluted liquid fear': 0.002,
      'liquid fear': 0.01,
      'concentrated liquid fear': 0.04,
    });
    const r = resolveComponent(s, 'poe2', 'Fear');
    expect(r?.value).toBe(0.002);
    expect(r?.itemName).toBe('Diluted Liquid Fear');
    expect(r?.tiers).toHaveLength(3);
  });

  test('poe2 ignores Potent and Ancient variants', () => {
    const s = sheet({
      'potent liquid ferocity': 1.76,
      'ancient liquid ferocity': 0.001,
      'liquid ferocity': 0.3,
    });
    const r = resolveComponent(s, 'poe2', 'Ferocity');
    expect(r?.value).toBe(0.3);
    expect(r?.tiers).toHaveLength(1);
  });

  test('unpriced components resolve to undefined', () => {
    expect(resolveComponent(sheet({}), 'poe2', 'Ire')).toBeUndefined();
    expect(resolveComponent(sheet({}), 'poe1', 'Clear')).toBeUndefined();
  });
});

describe('displayPrice', () => {
  // Live shape from the poe2 exchange API: primary divine, 1 div = 10.5 c = 407.2 ex.
  const rates = { exalted: 407.2, chaos: 10.5 };

  test('readable values stay in the primary unit', () => {
    expect(displayPrice(sheet({}, rates), 2.92)).toEqual({ value: 2.92, unit: 'divine' });
    expect(displayPrice(sheet({}, rates), 0.1)).toEqual({ value: 0.1, unit: 'divine' });
  });

  test('small values downshift to the largest unit still showing 0.1+', () => {
    expect(displayPrice(sheet({}, rates), 0.05)).toEqual({ value: 0.05 * 10.5, unit: 'chaos' });
    expect(displayPrice(sheet({}, rates), 0.00028).unit).toBe('exalted');
  });

  test('bigger-than-primary units (rate < 1) are never chosen', () => {
    expect(displayPrice(sheet({}, { divine: 0.003 }), 0.05)).toEqual({ value: 0.05, unit: 'divine' });
  });

  test('no rates means no conversion', () => {
    expect(displayPrice(sheet({}), 0.0001)).toEqual({ value: 0.0001, unit: 'divine' });
  });
});
