# ShuffleNook

Free, ad-free classic games. Built with Astro and hosted on Cloudflare Workers as static files.

## Run it

Needs the Node version in `.nvmrc` or newer.

```sh
npm install
npm run dev        # http://localhost:4321
npm test           # rules, hints and saved games
npm run check      # types
npm run build      # runs the tests and type checks, then writes dist/
npm run preview    # builds, then runs it the way Cloudflare will
npm run deploy     # tests, builds, then deploys to Cloudflare from your computer
```

## Deploy from GitHub

In the Cloudflare dashboard, go to Workers & Pages, create an application and import this repository.

- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`

Each push to the main branch then updates the site. If a test or type check fails, the build stops and the live site stays as it was. Add `shufflenook.com` and `www.shufflenook.com` under the Worker's custom domains.

## Branches

- **`main`** is the live site. A push deploys it.
- **`beta`** is for work in progress. Cloudflare gives it a preview address that starts with the branch name, so changes can be tried on a real phone first.

Anyone can open a preview, but `public/_headers` tells search engines not to list them. Don't block them in `robots.txt`, or search engines will never see that instruction.

Previews need **Preview Builds** turned on in the Worker's build settings, with `npx wrangler preview` as the preview command.

Previews show a banner that links to feedback and the live site. It comes from `src/components/BetaBanner.astro` and is left out when Cloudflare builds `main`. To see it on your computer, run `WORKERS_CI_BRANCH=beta npm run dev`.

## Security headers

`public/_headers` sets them. The content security policy allows only the site's own files, and no inline scripts. If something new needs an outside service, such as sign-in, add its address there.

## Write a post

Add a Markdown file to `src/content/blog/`. The file name becomes the address, so `draw-one-or-three.md` is `/blog/draw-one-or-three`.

```md
---
title: Draw one or draw three?
description: One sentence for the post list and search results.
date: 2027-01-05
play: solitaire
draft: true
---
```

`play` picks the game that the button under the post opens.

Drafts show in `npm run dev` but aren't built. Remove `draft: true` to include the post.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/pages/` | Home, games, about, blog, RSS feed and 404 page |
| `src/content/blog/` | Blog posts |
| `src/games/shared/` | The page, stats and styles for every game, and the cards and table for card games |
| `src/games/solitaire/` | Klondike rules, hints, saving and page setup |
| `src/games/freecell/` | FreeCell rules, solver, hints, saving and page setup |
| `src/games/spider/` | Spider rules, hints, saving and page setup |
| `src/games/mahjong/` | Mahjong Solitaire rules, layouts, tile art, table and page setup |
| `src/games/checkers/` | Checkers rules, computer player, 3D and plain boards, and page setup |
| `src/games/board3d/` | Camera, light, movement and wood grain for 3D board games, using [Three.js](https://threejs.org) |
| `tests/` | Tests for everything that doesn't need a browser |
| `integrations/` | Builds the offline service worker |
| `src/layouts/Base.astro` | Header and footer |
| `public/` | Icon, images and fonts (Zilla Slab, SIL Open Font License) |

## Adding a card game

`src/games/shared/` does most of the work: `table.ts` handles drawing, dragging, tapping, keys and screen readers, and `page.ts` runs the toolbar, dialogs, timer, stats, links and saving. A new game needs:

1. A folder in `src/games/` with its rules, and a `main.ts` that describes the game to `runCardGame`. `src/games/freecell/` is a good one to copy, or `src/games/spider/` for a game with two decks.
2. A page in `src/pages/` that uses `GamePage.astro`.
3. Tests for its rules and saved games.
4. A line in the home page's game list, and in the list of games in its script, plus a how-to post.

### Games without cards

Give `runPage` a `surface`, which draws the game and turns taps and keys into moves. The rest of the page comes with it. `src/games/mahjong/` works this way.

### Games against the computer

A game's `reply` finds the other side's move, and `isOver` says when it has been won, lost or drawn. In checkers, the computer thinks in a worker so the board stays smooth. With two players on one device, `reply` has nothing to do, because both sides' moves come from the table. A player somewhere else would be another kind of `reply`, one that waits for a move to arrive.

3D boards load only on the page that needs them. Always offer a way to play without 3D too: `src/games/checkers/table.ts` keeps a button on every square, which also makes the game work with keyboards and screen readers.

### Adding a mahjong layout

Add its places to `layouts.ts`, its stats name to `keys.ts`, and its name and button to `main.ts` and `mahjong.astro`. Then run `npm run check-deals its-name`, which builds all 999,999 deals and plays each one to a win. It takes several minutes.

## Things to keep stable

- **Storage names** in each game's `keys.ts`. Changing them loses people's games and stats.
- **How cards are dealt:** `shuffledDeck` in `src/games/shared/cards.ts` for solitaire and the `deal` functions in `src/games/freecell/engine.ts`, `src/games/spider/engine.ts` and `src/games/mahjong/engine.ts`, plus the layouts in `src/games/mahjong/layouts.ts`. Changing any of them alters every shared deal and saved game. Tests guard them all.

## Offline play

The build writes `dist/sw.js`, which saves the site on the player's device. Pages load from the network first, so people who are online always get the latest version. It doesn't run in `npm run dev`; use `npm run preview` to try it.

## License

The code is under the [MIT License](LICENSE). The Zilla Slab font in `public/fonts/` has its own license, the SIL Open Font License, included beside it. The Chinese characters on the mahjong tiles are outlines from Noto Serif SC, under the same license.

The ShuffleNook name and logo aren't covered by the MIT License. If you run your own version, please use your own name and branding. The logo files are `public/icon.svg` and `public/icons/`.
