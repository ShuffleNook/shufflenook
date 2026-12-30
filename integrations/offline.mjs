// Writes dist/sw.js after each build, with the list of files to keep for offline play.
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

/** Blog posts are saved as they are read, except these, which the games link to. */
const KEEP = ['blog/how-to-play-solitaire.html', 'images/klondike-table.svg',
  'blog/how-to-play-freecell.html', 'images/freecell-table.svg',
  'blog/how-to-play-spider.html', 'images/spider-table.svg',
  'blog/how-to-play-mahjong-solitaire.html', 'images/mahjong-free.svg',
  'blog/how-to-play-checkers.html', 'images/checkers-jump.svg'];
const SKIP = [/^blog\//, /^images\//, /\.(xml|txt)$/, /^404\.html$/, /^sw\.js$/, /^_headers$/];

export default function offline() {
  return {
    name: 'offline',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const all = (await readdir(root, { recursive: true, withFileTypes: true }))
          .filter((f) => f.isFile()).map((f) => path.relative(root, path.join(f.parentPath, f.name)).replaceAll('\\', '/')).sort();
        const files = all.filter((f) => KEEP.includes(f) || !SKIP.some((r) => r.test(f)));
        const template = await readFile(new URL('./sw.template.js', import.meta.url), 'utf8');
        const hash = createHash('sha256').update(template);
        for (const f of files) hash.update(f).update(await readFile(path.join(root, f)));
        const urls = files.map((f) => '/' + f.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, ''));
        await writeFile(path.join(root, 'sw.js'),
          template.replace("'__VERSION__'", JSON.stringify(hash.digest('hex').slice(0, 12))).replace("'__FILES__'", JSON.stringify(urls)));
        logger.info(`sw.js keeps ${urls.length} files for offline play`);
      },
    },
  };
}
