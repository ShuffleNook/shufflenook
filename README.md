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

## Write a post

Add a Markdown file to `src/content/blog/`. The file name becomes the address, so `draw-one-or-three.md` is `/blog/draw-one-or-three`.

```md
---
title: Draw one or draw three?
description: One sentence for the post list and search results.
date: 2027-01-05
draft: true
---
```

Drafts show in `npm run dev` but aren't built. Remove `draft: true` to include the post.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/pages/` | Home, solitaire, blog, RSS feed and 404 page |
| `src/content/blog/` | Blog posts |
| `src/games/shared/` | Cards, table, stats and styles for every card game |
| `src/games/solitaire/` | Klondike rules, hints, saving and page code |
| `tests/` | Tests for everything that doesn't need a browser |
| `integrations/` | Builds the offline service worker |
| `src/layouts/Base.astro` | Header and footer |
| `public/` | Icon, images and fonts (Zilla Slab, SIL Open Font License) |

## Adding a card game

`src/games/shared/table.ts` handles drawing, dragging, tapping, keys and screen readers. A new game supplies a rules engine, a layout and what happens on each move. `src/games/solitaire/main.ts` is the example to follow.

## Things to keep stable

- **Storage names** in `src/games/solitaire/keys.ts`. Changing them loses people's games and stats.
- **`shuffledDeck`** in `src/games/shared/cards.ts`. Changing it alters every shared deal and saved game. A test guards it.

## Offline play

The build writes `dist/sw.js`, which saves the site on the player's device. Pages load from the network first, so people who are online always get the latest version. It doesn't run in `npm run dev`; use `npm run preview` to try it.

## License

The code is under the [MIT License](LICENSE). The Zilla Slab font in `public/fonts/` has its own license, the SIL Open Font License, included beside it.

The ShuffleNook name and logo aren't covered by the MIT License. If you run your own version, please use your own name and branding. The logo files are `public/icon.svg` and `public/icons/`.
