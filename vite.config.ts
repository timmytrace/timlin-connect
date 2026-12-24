import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import { sitemapPlugin } from './scripts/sitemap';
import { prerenderMetaPlugin } from './scripts/prerender-meta';
import { publicationDate } from './content/publishing.mjs';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      plugins: [sitemapPlugin(), prerenderMetaPlugin()],
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        // The day this build published against, in the author's timezone, so
        // the bundle cannot disagree with the redirect rules, prerendered
        // pages and sitemap entries emitted beside it. Asking the visitor's
        // clock instead is what produced a 404 on an advertised URL. See
        // content/publishing.mjs.
        //
        // A dated post therefore needs a deploy on or after its date to go
        // live; the scheduled job in .github/workflows/ci.yml is what provides
        // one.
        __PUBLICATION_TODAY__: JSON.stringify(publicationDate())
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
