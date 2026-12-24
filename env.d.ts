export {};

declare global {
  /**
   * The date this build published against, `YYYY-MM-DD`, in the timezone named
   * by `PUBLICATION_TIME_ZONE` in content/publishing.mjs. Substituted by Vite's
   * `define`, so it is a literal in the emitted bundle rather than a lookup.
   *
   * Read it only through `isPublished` in content/posts.ts. It is the build's
   * answer, not the reader's: comparing a post date against the visitor's own
   * clock is the bug this replaced, and reintroducing it puts the app back out
   * of step with the redirect rules and prerendered pages shipped beside it.
   *
   * `declare global` inside a module because tsconfig sets
   * `moduleDetection: "force"`, which would otherwise scope this to this file.
   */
  const __PUBLICATION_TODAY__: string;
}
