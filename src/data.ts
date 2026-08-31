// Bundled anoint recipes (normalized from Lailloken/Exile-UI, MIT — see
// tools/build-data.mjs) plus the currency tier tables the recipe indices
// point into.
import type { AddonGame } from './types';
import poe1Raw from '../data/anoints.poe1.json';
import poe2Raw from '../data/anoints.poe2.json';

export interface AnointEntry {
  name: string;
  /** 1-based indices into the game's currency tier list. */
  recipe: number[];
  stats: string[];
}

export interface AnointGroup {
  id: string;
  label: string;
  recipeSize: number;
  entries: AnointEntry[];
}

export interface AnointData {
  version: number;
  source: string;
  sourceTimestamp: string | null;
  groups: AnointGroup[];
}

export const ANOINTS: Record<AddonGame, AnointData> = {
  poe1: poe1Raw as AnointData,
  poe2: poe2Raw as AnointData,
};

export interface CurrencyInfo {
  /** Short label for recipe chips ("Amber", "Fear"). */
  short: string;
  /** Display name ("Amber Oil", "Liquid Fear"); pricing candidates live in
   *  ninja.ts's componentNames, which also covers the PoE2 concentration
   *  tiers. */
  full: string;
}

// Tier order matters: recipe indices are 1-based positions in these lists.
const OILS = [
  'Clear',
  'Sepia',
  'Amber',
  'Verdant',
  'Teal',
  'Azure',
  'Indigo',
  'Violet',
  'Crimson',
  'Black',
  'Opalescent',
  'Silver',
  'Golden',
  'Prismatic',
];

const EMOTIONS = [
  'Ire',
  'Guilt',
  'Greed',
  'Paranoia',
  'Envy',
  'Disgust',
  'Despair',
  'Fear',
  'Suffering',
  'Isolation',
  'Melancholy',
  'Ferocity',
  'Contempt',
];

export const CURRENCIES: Record<AddonGame, CurrencyInfo[]> = {
  poe1: OILS.map((name) => ({ short: name, full: `${name} Oil` })),
  poe2: EMOTIONS.map((name) => ({ short: name, full: `Liquid ${name}` })),
};

/** Recipe component for a 1-based index; out-of-range never happens with data
 *  that passed build-data.mjs, but degrade to a placeholder rather than throw. */
export function currencyAt(game: AddonGame, index: number): CurrencyInfo {
  return CURRENCIES[game][index - 1] ?? { short: `#${index}`, full: `#${index}` };
}
