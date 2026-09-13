// poe.ninja's (unofficial) economy API, reduced to the one exchange type each
// game needs: Oil (PoE1) and Delirium (PoE2 — distilled emotions live there).
// Same endpoints the Economy add-on uses, verified Aug 2026.
import type { AddonFetchResponse, AddonGame, AddonHost } from './types';

const NINJA = 'https://poe.ninja';
// Exchange-overview `image` paths are relative to GGG's image CDN, not to
// poe.ninja (where they 404).
const POECDN = 'https://web.poecdn.com';

const EXCHANGE_TYPE: Record<AddonGame, string> = { poe1: 'Oil', poe2: 'Delirium' };

const PRICES_TTL_SECONDS = 60 * 60;
const LEAGUES_TTL_SECONDS = 12 * 60 * 60;

export interface League {
  name: string;
  displayName: string;
}

export interface ComponentPrice {
  value: number;
  icon?: string;
}

export interface PriceSheet {
  league: string;
  /** The league's primary currency id ("chaos" / "divine"). */
  unit: string;
  /** Other units per one primary unit (e.g. { exalted: 407, chaos: 10.5 }). */
  rates: Record<string, number>;
  fetchedAt: number;
  /** Keyed by the full item name, lowercased ("amber oil", "liquid fear"). */
  byName: Record<string, ComponentPrice>;
}

const UNIT_SHORT: Record<string, string> = { chaos: 'c', divine: 'div', exalted: 'ex', mirror: 'mir' };

export function unitLabel(id: string): string {
  return UNIT_SHORT[id] ?? id;
}

export interface ResolvedComponent {
  value: number;
  icon?: string;
  /** The item actually priced ("Amber Oil", "Diluted Liquid Fear"). */
  itemName: string;
  /** Every tier's price, for the tooltip (PoE2 only has more than one). */
  tiers: { itemName: string; value: number }[];
}

/**
 * Candidate poe.ninja item names for one recipe component, cheapest-usable
 * first as display preference. PoE1 oils are a single item; a PoE2 emotion is
 * sold at three usable concentrations (Diluted / base / Concentrated) that all
 * produce the same tree notable, so the cheapest one is the honest cost.
 * Potent grants a different, exclusive notable pool and Ancient variants
 * can't instill amulets at all — neither is ever a candidate.
 */
export function componentNames(game: AddonGame, shortName: string): string[] {
  if (game === 'poe1') return [`${shortName} Oil`];
  return [`Diluted Liquid ${shortName}`, `Liquid ${shortName}`, `Concentrated Liquid ${shortName}`];
}

export function resolveComponent(
  sheet: PriceSheet,
  game: AddonGame,
  shortName: string,
): ResolvedComponent | undefined {
  const tiers: ResolvedComponent['tiers'] = [];
  let best: { itemName: string; price: ComponentPrice } | undefined;
  for (const itemName of componentNames(game, shortName)) {
    const price = sheet.byName[itemName.toLowerCase()];
    if (!price) continue;
    tiers.push({ itemName, value: price.value });
    if (!best || price.value < best.price.value) best = { itemName, price };
  }
  if (!best) return undefined;
  return { value: best.price.value, icon: best.price.icon, itemName: best.itemName, tiers };
}

type Net = NonNullable<AddonHost['net']>;

async function getJson<T>(net: Net, url: string, ttlSeconds: number): Promise<T> {
  const res: AddonFetchResponse = net.fetchCached
    ? await net.fetchCached(url, ttlSeconds)
    : await net.fetch(url);
  if (res.status !== 200) throw new Error(`poe.ninja returned HTTP ${res.status}`);
  try {
    return JSON.parse(res.body) as T;
  } catch {
    throw new Error('poe.ninja returned something that is not JSON');
  }
}

/**
 * `economyLeagues` is already the live set, newest first. Its `indexed` flag
 * is not a usable filter: poe.ninja leaves a new league `false` for its first
 * weeks and every hardcore league `false` for good, so filtering on it offered
 * only the league that had just ended. Standard and Hardcore are dropped
 * instead, as the Economy add-on does.
 */
export async function fetchLeagues(net: Net, game: AddonGame): Promise<League[]> {
  const data = await getJson<{
    economyLeagues?: { name: string; displayName?: string }[];
  }>(net, `${NINJA}/${game}/api/data/index-state`, LEAGUES_TTL_SECONDS);
  return (data.economyLeagues ?? [])
    .filter((l) => l.name !== 'Standard' && l.name !== 'Hardcore')
    .map((l) => ({ name: l.name, displayName: l.displayName || l.name }));
}

interface CoreItem {
  id: string;
  name: string;
  image?: string;
}

interface ExchangeOverview {
  core?: { items?: CoreItem[]; primary?: string; rates?: Record<string, number> };
  lines?: { id: string; primaryValue: number }[];
  items?: CoreItem[];
}

/**
 * Values arrive in the league's primary currency, which can make cheap
 * components unreadable ("0.00028 div"). Anything under 0.1 primary is
 * re-quoted in the largest unit that still shows at least 0.1 (rates are
 * "per one primary", so a smaller rate means a bigger unit). Sorting always
 * uses the raw primary value, so mixed display units never reorder anything.
 */
export function displayPrice(sheet: PriceSheet, value: number): { value: number; unit: string } {
  if (value >= 0.1) return { value, unit: sheet.unit };
  const candidates = Object.entries(sheet.rates).sort((a, b) => a[1] - b[1]);
  for (const [unit, rate] of candidates) {
    if (rate > 1 && value * rate >= 0.1) return { value: value * rate, unit };
  }
  return { value, unit: sheet.unit };
}

/**
 * `force` drops the disk cache down to its 60-second floor so a Refresh click
 * actually refetches (and re-primes the cache for the next panel open).
 */
export async function fetchPrices(
  net: Net,
  game: AddonGame,
  league: string,
  force = false,
): Promise<PriceSheet> {
  const url =
    `${NINJA}/${game}/api/economy/exchange/current/overview` +
    `?league=${encodeURIComponent(league)}&type=${EXCHANGE_TYPE[game]}`;
  const data = await getJson<ExchangeOverview>(net, url, force ? 60 : PRICES_TTL_SECONDS);

  const meta = new Map<string, CoreItem>();
  for (const item of [...(data.core?.items ?? []), ...(data.items ?? [])]) meta.set(item.id, item);

  const byName: Record<string, ComponentPrice> = {};
  for (const line of data.lines ?? []) {
    if (typeof line.primaryValue !== 'number' || line.primaryValue <= 0) continue;
    const item = meta.get(line.id);
    const name = (item?.name ?? line.id).toLowerCase();
    byName[name] = {
      value: line.primaryValue,
      icon: item?.image ? `${POECDN}${item.image}` : undefined,
    };
  }

  return {
    league,
    unit: data.core?.primary ?? 'chaos',
    rates: data.core?.rates ?? {},
    fetchedAt: Date.now(),
    byName,
  };
}
