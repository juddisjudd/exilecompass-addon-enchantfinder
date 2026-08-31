# Enchant Finder

ExileCompass add-on: an anoint recipe finder for both games.

- **PoE1** — blight oil anoints for amulet notables (3 oils) and blight tower
  enchants for rings (2 oils)
- **PoE2** — liquid emotion instills for amulet notables (3 emotions, and the
  order matters — the chips are numbered)

Search by passive name or stat text (wrap the query in slashes for regex,
e.g. `/movement|skill speed/`), and sort by live anoint cost — component
prices come from poe.ninja for the selected league, with per-recipe totals.
The recipe list itself is bundled, so browsing works offline.

PoE2 pricing note: a tree-notable recipe accepts any usable concentration
(Diluted / base / Concentrated), so each component is priced at its cheapest
usable tier — the chip tooltip lists all three. Potent liquids grant a
separate pool of exclusive notables (not in this data), and Ancient variants
can't instill amulets at all; neither is ever priced in.

## Identity

- ID: dev.juddisjudd.enchantfinder-addon
- Author: Judd

## Permissions

- `storage.read` / `storage.write` — remembers the selected league, tab, and sort
- `game.read` — follows the overlay's PoE1/PoE2 switch
- `network.fetch:poe.ninja` — league list and component prices
- `network.fetch:web.poecdn.com` — oil / emotion icons (cached on disk by the host)

## Develop

1. `npm install`
2. `npm run check` — type-check
3. `npm run test` — unit tests for the query/sort/cost logic (needs bun)
4. `npm run build` — bundle to `dist/panel.js`

The panel entry (`src/panel.ts`) default-exports a `mount(ctx)` function. `ctx.root`
is where you render; `ctx.host` is the permission-gated bridge.

## Recipe data

`data/anoints.poe1.json` and `data/anoints.poe2.json` are generated — never
hand-edit them. They are normalized from the anoint tables in
[Lailloken/Exile-UI](https://github.com/Lailloken/Exile-UI) (MIT), which tracks
game patches. To refresh after a patch:

```bash
npm run sync-data -- --source path/to/Exile-UI
```

The sync shape-checks everything (recipe sizes, index ranges, entry counts) and
fails loudly if the upstream format changes. Recipe numbers are 1-based indices
into the oil / distilled-emotion tier lists in `src/data.ts`.

## Publish

1. Bump the version in `plugin.manifest.json` and `package.json` (they must match).
2. Tag `vX.Y.Z` and push it — the workflow builds, packages, and releases.
3. Add/update the entry in the ExileCompass registry (`registry.v1.json`)
   with `latestVersion` and `repoUrl`.

## Credits

- Anoint recipe data derived from [Lailloken/Exile-UI](https://github.com/Lailloken/Exile-UI) (MIT License, © 2022 Lailloken)
- Prices by [poe.ninja](https://poe.ninja)
