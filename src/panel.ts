import type { AddonGame, MountFn } from './types';
import { ANOINTS, currencyAt, type AnointEntry, type AnointGroup } from './data';
import { buildMatcher, formatValue, recipeCost, sortEntries, type SortMode } from './filter';
import {
  displayPrice,
  fetchLeagues,
  fetchPrices,
  resolveComponent,
  unitLabel,
  type League,
  type PriceSheet,
} from './ninja';

const MAX_ROWS = 250;
const SORT_MODES: { id: SortMode; label: string }[] = [
  { id: 'name', label: 'Name' },
  { id: 'cheap', label: 'Cheapest first' },
  { id: 'pricey', label: 'Priciest first' },
];

const CSS = `
  .ef { display:flex; flex-direction:column; height:100%; gap:6px; font-size:11px; }
  .ef-bar { display:flex; align-items:center; gap:6px; flex-wrap:wrap; flex:0 0 auto; }
  .ef-game { font-weight:700; letter-spacing:.06em; text-transform:uppercase; font-size:10px; color:var(--c-primary);
    border:1px solid rgba(167,154,133,.4); padding:3px 6px; }
  .ef select, .ef input, .ef button { font:inherit; color:var(--c-primary); background:#121214;
    border:1px solid rgba(167,154,133,.34); padding:3px 6px; }
  .ef button { cursor:pointer; }
  .ef button:hover:not(:disabled) { border-color:rgba(237,230,213,.5); }
  .ef button:disabled { opacity:.4; cursor:default; }
  .ef-status { margin-left:auto; font-size:10px; color:var(--c-accent); }
  .ef-error { color:#e2333c; font-size:10.5px; flex:0 0 auto; }
  .ef-tabs { display:flex; gap:3px; flex:0 0 auto; }
  .ef-tab { padding:2px 7px; font-size:10px; font-weight:600; background:transparent; }
  .ef-tab.on { background:rgba(237,230,213,.14); border-color:rgba(237,230,213,.5); }
  .ef-search { width:100%; box-sizing:border-box; flex:0 0 auto; }
  .ef-list { flex:1 1 auto; min-height:0; overflow-y:auto; border:1px solid rgba(167,154,133,.18);
    scrollbar-width:none; }
  .ef-list::-webkit-scrollbar { display:none; }
  .ef-row { display:flex; flex-direction:column; gap:3px; padding:6px; border-bottom:1px solid rgba(167,154,133,.1); }
  .ef-row:hover { background:rgba(167,154,133,.07); }
  .ef-top { display:flex; align-items:baseline; justify-content:space-between; gap:8px; }
  .ef-name { font-weight:600; color:var(--c-primary); min-width:0; }
  .ef-cost { font-variant-numeric:tabular-nums; white-space:nowrap; font-weight:600; }
  .ef-stat { color:var(--c-accent); font-size:10.5px; line-height:1.35; }
  .ef-recipe { display:flex; flex-wrap:wrap; gap:4px; margin-top:1px; }
  .ef-chip { display:inline-flex; align-items:center; gap:4px; border:1px solid rgba(167,154,133,.28);
    background:rgba(167,154,133,.07); padding:1px 6px 1px 3px; font-size:10px; color:var(--c-primary); }
  .ef-chip img { width:16px; height:16px; object-fit:contain; }
  .ef-chip .n { color:var(--c-accent); font-size:9px; font-weight:700; }
  .ef-chip .p { color:var(--c-accent); font-size:9.5px; font-variant-numeric:tabular-nums; }
  .ef-empty { padding:10px 6px; color:var(--c-accent); font-style:italic; }
  .ef-foot { flex:0 0 auto; font-size:9.5px; color:var(--c-accent); display:flex; justify-content:space-between; gap:8px; }
`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};

interface State {
  game: AddonGame;
  groupId: string;
  query: string;
  sort: SortMode;
  leagues: League[];
  league: string;
  prices: PriceSheet | null;
  loading: boolean;
  error: string;
}

const mount: MountFn = async ({ root, host }) => {
  root.innerHTML = '';
  const style = el('style');
  style.textContent = CSS;
  root.append(style);

  if (!host.net || !host.game) {
    root.append(el('p', 'ef-error', 'This add-on needs a newer ExileCompass (the host must provide network and game access).'));
    return;
  }
  const net = host.net;
  const gameApi = host.game;

  const state: State = {
    game: await gameApi.get(),
    groupId: '',
    query: '',
    sort: 'name',
    leagues: [],
    league: '',
    prices: null,
    loading: false,
    error: '',
  };

  const savedSort = await host.storage.get('sort');
  if (SORT_MODES.some((m) => m.id === savedSort)) state.sort = savedSort as SortMode;

  const groups = (): AnointGroup[] => ANOINTS[state.game].groups;
  const activeGroup = (): AnointGroup => groups().find((g) => g.id === state.groupId) ?? groups()[0];

  const priceFor = (recipeIndex: number): number | undefined =>
    state.prices
      ? resolveComponent(state.prices, state.game, currencyAt(state.game, recipeIndex).short)?.value
      : undefined;

  // ── data loading ─────────────────────────────────────────────────────────
  async function loadLeagues(): Promise<void> {
    try {
      state.leagues = await fetchLeagues(net, state.game);
      state.error = '';
    } catch (e) {
      state.leagues = [];
      state.error = `Could not load leagues: ${(e as Error).message}`;
    }
    const saved = await host.storage.get(`league:${state.game}`);
    const known = state.leagues.map((l) => l.name);
    state.league = saved && known.includes(saved) ? saved : (known[0] ?? saved ?? 'Standard');
  }

  async function loadPrices(force = false): Promise<void> {
    state.loading = true;
    state.error = '';
    render();
    try {
      state.prices = await fetchPrices(net, state.game, state.league, force);
    } catch (e) {
      state.error = `Prices unavailable: ${(e as Error).message}`;
    } finally {
      state.loading = false;
    }
    render();
  }

  async function switchGame(game: AddonGame): Promise<void> {
    state.game = game;
    state.prices = null;
    state.query = '';
    state.error = '';
    state.groupId = (await host.storage.get(`group:${game}`)) ?? groups()[0].id;
    render();
    await loadLeagues();
    await loadPrices();
  }

  // ── rendering ────────────────────────────────────────────────────────────
  const shell = el('div', 'ef');
  root.append(shell);

  // Icons go through the host's disk cache when it offers one; older hosts
  // (and any failed fetch) fall back to the CDN URL, which <img> can load
  // cross-origin without CORS.
  const iconCache = new Map<string, Promise<string>>();
  function resolveIcon(url: string): Promise<string> {
    if (!net.fetchImage) return Promise.resolve(url);
    let p = iconCache.get(url);
    if (!p) {
      p = net.fetchImage(url).catch(() => url);
      iconCache.set(url, p);
    }
    return p;
  }

  function recipeChip(recipeIndex: number, position: number): HTMLElement {
    const currency = currencyAt(state.game, recipeIndex);
    const resolved = state.prices ? resolveComponent(state.prices, state.game, currency.short) : undefined;
    const chip = el('span', 'ef-chip');
    // PoE2 instills are order-sensitive (the same three emotions in another
    // order give a different notable), so the chips carry their position.
    if (state.game === 'poe2') chip.append(el('span', 'n', `${position}`));
    if (resolved?.icon) {
      const img = el('img');
      img.alt = '';
      img.loading = 'lazy';
      img.onerror = () => img.remove();
      void resolveIcon(resolved.icon).then((src) => {
        img.src = src;
      });
      chip.append(img);
    }
    chip.append(currency.short);
    if (resolved && state.prices) {
      const sheet = state.prices;
      const shown = displayPrice(sheet, resolved.value);
      chip.append(' ', el('span', 'p', `${formatValue(shown.value)}${unitLabel(shown.unit)}`));
      chip.title = resolved.tiers
        .map((t) => {
          const d = displayPrice(sheet, t.value);
          return `${t.itemName} — ${formatValue(d.value)} ${d.unit}`;
        })
        .join('\n');
    } else {
      chip.title = currency.full;
    }
    return chip;
  }

  function row(entry: AnointEntry): HTMLElement {
    const r = el('div', 'ef-row');

    const top = el('div', 'ef-top');
    const name = el('div', 'ef-name', entry.name);
    name.title = entry.name;
    top.append(name);
    const cost = state.prices ? recipeCost(entry, priceFor) : undefined;
    if (cost !== undefined && state.prices) {
      const shown = displayPrice(state.prices, cost);
      top.append(el('div', 'ef-cost', `${formatValue(shown.value)} ${unitLabel(shown.unit)}`));
    }
    r.append(top);

    for (const stat of entry.stats) r.append(el('div', 'ef-stat', stat));

    const recipe = el('div', 'ef-recipe');
    entry.recipe.forEach((index, i) => recipe.append(recipeChip(index, i + 1)));
    r.append(recipe);
    return r;
  }

  function render(): void {
    shell.innerHTML = '';

    const bar = el('div', 'ef-bar');
    bar.append(el('span', 'ef-game', state.game === 'poe1' ? 'PoE 1' : 'PoE 2'));

    const leagueSel = el('select');
    const names = state.leagues.length ? state.leagues : [{ name: state.league, displayName: state.league }];
    for (const l of names) {
      const opt = el('option', undefined, l.displayName);
      opt.value = l.name;
      opt.selected = l.name === state.league;
      leagueSel.append(opt);
    }
    leagueSel.addEventListener('change', () => {
      state.league = leagueSel.value;
      void host.storage.set(`league:${state.game}`, state.league).then(() => loadPrices());
    });
    bar.append(leagueSel);

    const sortSel = el('select');
    for (const mode of SORT_MODES) {
      const opt = el('option', undefined, mode.label);
      opt.value = mode.id;
      opt.selected = mode.id === state.sort;
      sortSel.append(opt);
    }
    sortSel.addEventListener('change', () => {
      state.sort = sortSel.value as SortMode;
      void host.storage.set('sort', state.sort);
      render();
    });
    bar.append(sortSel);

    const refresh = el('button', undefined, state.loading ? 'Loading…' : 'Refresh');
    refresh.type = 'button';
    refresh.disabled = state.loading;
    refresh.title = 'Refetch poe.ninja prices';
    refresh.addEventListener('click', () => void loadPrices(true));
    bar.append(refresh);

    bar.append(el('span', 'ef-status', state.loading ? 'loading prices…' : ''));
    shell.append(bar);

    if (state.error) shell.append(el('div', 'ef-error', state.error));

    if (groups().length > 1) {
      const tabs = el('div', 'ef-tabs');
      for (const g of groups()) {
        const b = el('button', `ef-tab${g.id === activeGroup().id ? ' on' : ''}`, g.label);
        b.type = 'button';
        b.addEventListener('click', () => {
          state.groupId = g.id;
          void host.storage.set(`group:${state.game}`, g.id);
          render();
        });
        tabs.append(b);
      }
      shell.append(tabs);
    }

    const search = el('input', 'ef-search');
    search.type = 'search';
    search.placeholder = 'Search passives and stats… (/regex/ works too)';
    search.value = state.query;
    search.spellcheck = false;
    search.addEventListener('input', () => {
      state.query = search.value;
      renderList();
    });
    shell.append(search);

    const list = el('div', 'ef-list');
    shell.append(list);

    const foot = el('div', 'ef-foot');
    foot.append(
      el(
        'span',
        undefined,
        state.game === 'poe2'
          ? 'Recipes: Exile-UI (order matters) · Prices: poe.ninja, cheapest usable tier'
          : 'Recipes: Exile-UI · Prices: poe.ninja',
      ),
      el('span', undefined, state.prices ? state.league : ''),
    );
    shell.append(foot);

    function renderList(): void {
      list.innerHTML = '';
      const matcher = buildMatcher(state.query);
      const entries = sortEntries(activeGroup().entries.filter(matcher), state.sort, priceFor);
      if (entries.length === 0) {
        list.append(el('div', 'ef-empty', 'Nothing matches.'));
        return;
      }
      for (const entry of entries.slice(0, MAX_ROWS)) list.append(row(entry));
      if (entries.length > MAX_ROWS) {
        list.append(el('div', 'ef-empty', `Showing ${MAX_ROWS} of ${entries.length} — narrow the search to see the rest.`));
      }
    }
    renderList();

    // Focus follows the caret through re-renders triggered while typing.
    if (state.query) {
      search.focus();
      search.setSelectionRange(search.value.length, search.value.length);
    }
  }

  render();
  gameApi.onChange((game) => void switchGame(game));
  await switchGame(state.game);
};

export default mount;
