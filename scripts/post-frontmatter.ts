import fs from 'node:fs';
import path from 'node:path';
import { isPublished, publicationDate } from '../content/publishing.mjs';

/**
 * Reads blog post frontmatter at build time, for the plugins that run in Node.
 *
 * `content/posts.ts` cannot be imported here: it loads posts through
 * `import.meta.glob`, which exists only inside Vite's module graph. The sitemap
 * used to carry its own copy of this parsing, and the link-preview step would
 * have needed a third. Every one of them has to derive the same slug the SPA
 * routes on, or a preview file is written to a path nobody requests and the
 * post silently shares with the homepage's metadata. One reader keeps them in
 * lockstep.
 *
 * The publish-date rule was the same mistake one level up: a second copy here
 * and the original in content/posts.ts, asking two different clocks. It now
 * lives in content/publishing.mjs, which is plain ESM precisely so that this
 * file, the SPA and the tests can all import the one implementation.
 */

const POSTS_DIR = path.resolve(process.cwd(), 'content/posts');

export interface PostFrontmatter {
  slug: string;
  title: string;
  excerpt: string;
  date: string;
  image: string;
  author: string;
}

const stripQuotes = (value: string): string => {
  const trimmed = value.trim();
  if (
    trimmed.length > 1 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"');
  }
  return trimmed;
};

/** Same rule as `slugFromPath` in content/posts.ts: filename minus its date prefix. */
export const slugFromFilename = (file: string): string =>
  file.replace(/\.md$/, '').replace(/^\d{4}-\d{2}-\d{2}-/, '');


export const readPostFrontmatter = (): PostFrontmatter[] => {
  if (!fs.existsSync(POSTS_DIR)) return [];

  // Resolved once, so a slow build cannot straddle midnight and emit a
  // sitemap that disagrees with the redirect rules it shipped alongside.
  const today = publicationDate();

  return fs
    .readdirSync(POSTS_DIR)
    .filter((file) => file.endsWith('.md'))
    .map((file) => {
      const raw = fs.readFileSync(path.join(POSTS_DIR, file), 'utf-8');
      const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw.trim())?.[1] ?? '';
      const field = (key: string): string => {
        const match = new RegExp(`^${key}:[ \\t]*(.+)$`, 'm').exec(block);
        return match ? stripQuotes(match[1]) : '';
      };
      const slug = slugFromFilename(file);

      return {
        slug,
        title: field('title') || slug,
        excerpt: field('excerpt'),
        date: field('date'),
        image: field('image'),
        author: field('author') || 'Timlin Connect Team',
      };
    })
    // The same rule, the same clock and the same day as the SPA: content/
    // publishing.mjs, resolved once here and injected into the bundle by
    // vite.config.ts. This used to ask UTC while the browser asked the
    // visitor, which is how a post could own a redirect rule, a prerendered
    // page and a sitemap entry while the app rendered 404 over the top of it.
    .filter((post) => isPublished(post.date, today))
    .sort((a, b) => b.date.localeCompare(a.date));
};
