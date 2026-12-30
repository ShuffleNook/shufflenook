import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { getPosts } from '../posts';

export async function GET(context: APIContext) {
  return rss({
    title: 'ShuffleNook blog',
    description: 'How to play classic games, tips for winning, and news from ShuffleNook.',
    site: context.site!,
    trailingSlash: false,
    items: (await getPosts()).map(({ id, data }) => ({
      title: data.title, description: data.description, pubDate: data.date, link: `/blog/${id}`,
    })),
  });
}
