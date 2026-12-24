/**
 * Tests for the publish-date gate.
 *
 *     npm test
 *
 * This rule decides whether a URL the build advertises is one the app will
 * render. It used to be written twice against two different clocks, and the
 * cases below are the ones that divergence produced in practice - a post with
 * a redirect rule, a prerendered page and a sitemap entry, rendering 404 on
 * top of all three.
 *
 * `publicationDate` takes an injectable `now` precisely so these can assert
 * instants rather than whatever day the suite happens to run on. A test that
 * only passes in December is not a test.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PUBLICATION_TIME_ZONE,
  isPublished,
  publicationDate,
} from '../content/publishing.mjs';

/* ---------------------------------------------------------------- */
/* The rule                                                          */
/* ---------------------------------------------------------------- */

test('a post dated before today is published', () => {
  assert.equal(isPublished('2026-12-05', '2026-12-23'), true);
});

test('a post dated today is published', () => {
  assert.equal(isPublished('2026-12-23', '2026-12-23'), true);
});

test('a post dated tomorrow is not published', () => {
  assert.equal(isPublished('2026-12-24', '2026-12-23'), false);
});

test('a missing date is a content bug, not a schedule', () => {
  // Hiding the post would make a frontmatter typo look like a scheduling
  // decision, and the author would be looking for the wrong thing.
  assert.equal(isPublished('', '2026-12-23'), true);
});

test('comparison is lexicographic, which for YYYY-MM-DD is chronological', () => {
  // Guards against anyone "simplifying" this into Date arithmetic, where
  // 2026-12-9 and 2026-12-09 stop comparing the same way.
  assert.equal(isPublished('2026-09-30', '2026-10-01'), true);
  assert.equal(isPublished('2027-01-01', '2026-12-31'), false);
});

/* ---------------------------------------------------------------- */
/* The clock                                                         */
/* ---------------------------------------------------------------- */

test('the publication date is read in the author timezone, not UTC', () => {
  // 2026-12-24T01:46Z is 2026-12-23 at 20:46 in Toronto. This exact instant
  // is the regression: the build asked UTC and got the 24th, the browser
  // asked EST and got the 23rd, and a post dated 2026-12-24 was therefore
  // advertised by the build and 404ed by the app.
  const instant = new Date('2026-12-24T01:46:00Z');

  assert.equal(publicationDate(instant), '2026-12-23');
  assert.equal(instant.toISOString().slice(0, 10), '2026-12-24');
  assert.notEqual(publicationDate(instant), instant.toISOString().slice(0, 10));
});

test('a post dated tomorrow stays unpublished through the UTC rollover', () => {
  // The whole window the old code got wrong: 19:00 to 23:59 Toronto, when UTC
  // has already moved on. Every instant here must still answer "not yet".
  for (const instant of [
    '2026-12-24T00:00:00Z', // 19:00 Toronto, UTC rolls over
    '2026-12-24T01:46:00Z', // 20:46 Toronto, when this was observed
    '2026-12-24T04:59:00Z', // 23:59 Toronto, last minute before the date
  ]) {
    const today = publicationDate(new Date(instant));
    assert.equal(today, '2026-12-23', instant);
    assert.equal(isPublished('2026-12-24', today), false, instant);
  }
});

test('it publishes at local midnight, not UTC midnight', () => {
  // 05:00Z is 00:00 Toronto in winter. One minute earlier it is still the 23rd.
  assert.equal(publicationDate(new Date('2026-12-24T04:59:59Z')), '2026-12-23');
  assert.equal(publicationDate(new Date('2026-12-24T05:00:00Z')), '2026-12-24');
});

test('the offset follows daylight saving rather than being hardcoded', () => {
  // -05:00 in winter, -04:00 in summer. A fixed offset would put this one an
  // hour out for eight months of the year, which is invisible except on the
  // two days a year it moves a post by a day.
  assert.equal(publicationDate(new Date('2026-07-15T04:30:00Z')), '2026-07-15'); // 00:30 EDT
  assert.equal(publicationDate(new Date('2026-01-15T04:30:00Z')), '2026-01-14'); // 23:30 EST
});

test('the date is emitted as YYYY-MM-DD, which is what the rule compares', () => {
  const today = publicationDate(new Date('2026-07-04T16:00:00Z'));
  assert.match(today, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(today, '2026-07-04');
});

test('the publication timezone is named, so the build machine cannot decide it', () => {
  // CI runners and the Netlify builder are UTC; a laptop is not. Until this
  // was pinned, that difference alone changed which posts shipped.
  assert.equal(PUBLICATION_TIME_ZONE, 'America/Toronto');
});
