// Pure query / sort / cost logic, kept out of panel.ts so it can run under
// bun without a DOM.
import type { AnointEntry } from './data';

export type SortMode = 'name' | 'cheap' | 'pricey';

/** Price of one recipe component, in the league's primary currency. */
export type PriceLookup = (recipeIndex: number) => number | undefined;

/**
 * A query wrapped in slashes (`/veil.*damage/`) is a regex; anything else is
 * space-separated terms that must all appear in the name or a stat line.
 * An invalid regex matches nothing rather than throwing mid-keystroke.
 */
export function buildMatcher(query: string): (entry: AnointEntry) => boolean {
  const q = query.trim();
  if (q === '') return () => true;

  const slashed = /^\/(.+)\/$/.exec(q);
  if (slashed) {
    let re: RegExp;
    try {
      re = new RegExp(slashed[1], 'i');
    } catch {
      return () => false;
    }
    return (entry) => re.test(entry.name) || entry.stats.some((s) => re.test(s));
  }

  const terms = q.toLowerCase().split(/\s+/);
  return (entry) => {
    const haystack = `${entry.name}\n${entry.stats.join('\n')}`.toLowerCase();
    return terms.every((t) => haystack.includes(t));
  };
}

/** Total recipe cost; undefined while any component is unpriced. */
export function recipeCost(entry: AnointEntry, price: PriceLookup): number | undefined {
  let total = 0;
  for (const index of entry.recipe) {
    const value = price(index);
    if (value === undefined) return undefined;
    total += value;
  }
  return total;
}

export function sortEntries(entries: AnointEntry[], mode: SortMode, price: PriceLookup): AnointEntry[] {
  const sorted = [...entries];
  if (mode === 'name') {
    sorted.sort((a, b) => a.name.localeCompare(b.name, 'en'));
    return sorted;
  }
  const direction = mode === 'cheap' ? 1 : -1;
  sorted.sort((a, b) => {
    const ca = recipeCost(a, price);
    const cb = recipeCost(b, price);
    if (ca === undefined && cb === undefined) return a.name.localeCompare(b.name, 'en');
    if (ca === undefined) return 1;
    if (cb === undefined) return -1;
    return (ca - cb) * direction || a.name.localeCompare(b.name, 'en');
  });
  return sorted;
}

export function formatValue(v: number): string {
  if (!Number.isFinite(v)) return '—';
  if (v >= 1000) return Math.round(v).toLocaleString('en-US');
  if (v >= 100) return String(Math.round(v));
  if (v >= 10) return v.toFixed(1).replace(/\.0$/, '');
  if (v >= 1) return v.toFixed(2).replace(/\.?0+$/, '');
  return v.toPrecision(2).replace(/\.?0+$/, '');
}
