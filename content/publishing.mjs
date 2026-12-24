/**
 * When a dated post counts as published. One rule, one clock, three consumers.
 *
 * Why this file exists
 * --------------------
 * The rule used to be written twice - once in `content/posts.ts` for the SPA
 * and once in `scripts/post-frontmatter.ts` for the sitemap and the prerender
 * step - and each carried a comment saying it mirrored the other. They did not.
 * The build asked UTC (`new Date().toISOString()`) and the browser asked the
 * visitor's own clock (`getFullYear`/`getMonth`/`getDate`), so for up to a day
 * at a time the two disagreed about what was published, in whichever direction
 * the visitor's offset pointed:
 *
 *   Visitor behind UTC, build already past the date
 *     The build emits the post's redirect rule, its prerendered metadata and
 *     its sitemap entry. The SPA filters it out. The advertised URL renders
 *     the 404 view. Observed on 2026-12-23 in EST, three hours wide.
 *
 *   Visitor ahead of UTC, build not yet past the date
 *     The SPA lists and renders the post, because the markdown is in the
 *     bundle either way. The build emitted no per-post redirect rule and no
 *     prerendered page, so `/blog/<slug>` falls through to the generic shell:
 *     correct text, homepage metadata, absent from the sitemap. A link shared
 *     in that window previews as the homepage.
 *
 * Both failures are the same defect - two clocks - so the fix is one clock, in
 * one place, imported rather than restated.
 *
 * Why the author's timezone and not UTC
 * -------------------------------------
 * Post dates are written by hand in Ontario and read as "the day I published
 * this". Under UTC a post dated today goes live at 19:00 or 20:00 the previous
 * evening local, which is both surprising to the author and wrong on the face
 * of the page. Pinning the zone explicitly also stops the answer depending on
 * the build machine: CI runners and the Netlify builder are UTC, a laptop is
 * not, and until now that difference alone changed what shipped.
 *
 * Why the SPA does not call this at runtime
 * ------------------------------------------
 * It must not. The build decides what exists - redirect rules, prerendered
 * metadata, sitemap entries - so the only answer the SPA can safely hold is
 * the one the build already committed to. `vite.config.ts` resolves the date
 * once and injects it as `__PUBLICATION_TODAY__`, so every visitor sees the
 * set the deployed artifacts actually support, whatever their own clock says.
 * A tab left open across midnight is then stale rather than inconsistent,
 * which is the better of the two: a missing new post is a refresh away, and a
 * listed post that 404s is not.
 *
 * This is scheduling, not secrecy. `import.meta.glob` is eager, so a scheduled
 * post's markdown sits in the JavaScript bundle and anyone willing to read it
 * can. Do not put anything here that would be damaging to publish early; put
 * that on a branch.
 */

/**
 * The zone every publication date is read in.
 *
 * @type {string}
 */
export const PUBLICATION_TIME_ZONE = 'America/Toronto';

/**
 * Today's date in the publication timezone, as `YYYY-MM-DD`.
 *
 * `Intl` rather than arithmetic on UTC offsets, because the offset changes
 * twice a year and hardcoding -05:00 would be silently wrong from March to
 * November. `en-CA` formats as `YYYY-MM-DD`, which is the comparison format,
 * so there is nothing to reassemble.
 *
 * @param {Date} [now] Defaults to the current instant. Injected by the tests.
 * @returns {string}
 */
export const publicationDate = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: PUBLICATION_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);

/**
 * Whether a post with this frontmatter date is published as of `today`.
 *
 * A missing date is a content bug, not a schedule: the post is published, and
 * `date: ''` sorts to the end rather than hiding the article until someone
 * notices. Both dates are `YYYY-MM-DD`, so string comparison is date
 * comparison and no parsing is involved.
 *
 * @param {string} date Frontmatter `date`, `YYYY-MM-DD`, possibly empty.
 * @param {string} today Comparison date, from `publicationDate`.
 * @returns {boolean}
 */
export const isPublished = (date, today) => {
  if (!date) return true;
  return date <= today;
};
