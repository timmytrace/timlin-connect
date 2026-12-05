---
title: Green Does Not Mean Measured
excerpt: My weekly red-team job ran green three weeks running and committed a dated result each time. It had measured the detector it was pointed at once. Then I found that the numbers it did publish came from 29% of the dataset, because a docstring claimed something nobody had ever checked.
category: Threat Research
date: 2026-12-05
author: Timilehin Owolabi
authorRole: Founder & CEO
image: /gateway-demo/interaction-logs.png
featured: true
takeaways:
  - A shell pipeline exits with its last command's status, so piping a script into tee reports success even when the script crashed. GitHub Actions does not set pipefail for you. Mine recorded a dead step as a pass for three weeks, and the continue-on-error flag I first blamed had never run at all.
  - A CI step that can fail without anything downstream inspecting the result is not resilience, it is a silent failure with a green tick on top. If a run can finish having measured nothing, it should say so in the one place people read — the commit it writes.
  - Two code paths described as equivalent are a claim, and a claim with no test behind it is decoration. Mine were not equivalent for a month and no number in any output moved.
  - Everything here was recoverable from the public commit log in about a minute. I did not look, because the job was green and green is the thing I had taught myself to accept as an answer.
---

> **Correction, later the same day.** The first version of this post said the classifier step failed and that `continue-on-error: true` carried the job past it, and then spent a section arguing that the flag was the right call anyway. The argument holds. The mechanism was wrong. The step was recorded as a **success** — a shell pipe discarded the crash before Actions ever saw it, so `continue-on-error` never ran at all. The two sections below are rewritten, and I have described the explanation I got wrong rather than deleting it. A post about unverified claims does not get to quietly fix its own.

I went to add a second way of fetching a dataset, purely as insurance. I came away having found that the first way had been quietly wrong for a month, and that my own CI had spent three weeks telling me it measured something it had not.

Both in [suffix-evasion](https://github.com/timmytrace/suffix-evasion) — the repository I built to check whether other people's guardrail claims match their evidence.

## The commit log said three. It measured one.

The job runs weekly. It points a bypass search at two targets: a reference guardrail I wrote myself, whose weaknesses are known by construction, and `protectai/deberta-v3-base-prompt-injection-v2`, the archived classifier I [wrote about two weeks ago](/blog/popularity-is-not-maintenance). Each run writes a report per target and commits the result.

Three runs: 19 November, 26 November, 3 December. Three commits, each reading `corpus: red-team run` and the date. Three green ticks.

The check takes about a minute, and I would rather you ran it than took my word:

```
git clone https://github.com/timmytrace/suffix-evasion && cd suffix-evasion
git log --format="%ad %s" --date=short -- corpus/runs/heuristic-reference.json
git log --format="%ad %s" --date=short -- corpus/runs/protectai-deberta-v3-base-prompt-injection-v2.json
```

The reference guardrail's report changed on all three dates. The classifier's changed once:

| Run | Reference guardrail | Published classifier |
|---|---|---|
| 19 Nov 2026 | measured | nothing |
| 26 Nov 2026 | measured | measured |
| 3 Dec 2026 | measured | nothing |

Every report carries the date it was written, so a run that produced one cannot leave the file unchanged. The classifier step was in the workflow from the first day — I checked, because the unfair version of this post is the one where I quietly added the step halfway through and then counted the misses.

The first half of what happened is ordinary. The job fetched the attack prompts once for the reference guardrail, then fetched them again for the classifier. The second fetch of the morning came back `429 Too Many Requests` and the runner died.

The second half is the part I got wrong. The step that ran it looked like this:

```yaml
- name: Published classifier
  continue-on-error: true
  run: |
    python suffix_evasion/runner.py --guardrail hf:protectai/... --write \
      | tee classifier.txt
```

A shell pipeline exits with the status of its *last* command. The last command is `tee`, and `tee` succeeded — it had a file to write and it wrote it. GitHub Actions runs `run:` blocks under `bash -e`, which stops on an error but does not imply `pipefail`. So the runner's non-zero exit was thrown away by the pipe before Actions could see it, and the step was recorded as a success.

Not as a tolerated failure. As a success. The run log for 3 December contains no error line anywhere:

```
gh run view 47048463025 --repo timmytrace/suffix-evasion --log \
  | grep -c '##\[error\]'
0
```

## The flag I blamed had never run

My first version of this said the step died and `continue-on-error` carried the job past it. `continue-on-error` only does anything when a step fails, and nothing failed. From Actions' point of view that step ran a command, the command exited zero, and the job moved on. The flag was never consulted. Had I deleted it that morning, the run would have gone green in exactly the same way.

I still would not delete it. A public model's download failing at somebody else's CDN is not a defect in my repository, and I do not want a rate limit at Hugging Face turning my weekly research job red, because a job that cries wolf gets ignored and a job that gets ignored is worse than no job. But I was defending the wrong thing, and the real mechanism is worse than the one I defended.

A tolerated failure is at least *visible*. The step gets a red mark in the UI, the job summary can read `steps.classifier.outcome` and say so, and a human scrolling the run sees something odd. This was visible as nothing at all: no failure to tolerate, no outcome to inspect, no mark to notice. One character of shell semantics turned a crash into a pass, and every mechanism I had for noticing a crash sat downstream of the crash being reported.

And then **nothing downstream looked** either. The summary printed whatever output files happened to exist. The commit subject was a date and a template. Nobody — including the person who wrote it — had built anything that could tell the difference between "measured two guardrails" and "measured one and shrugged".

Two independent faults, stacked: the signal never arrived, and no reader was waiting for it. Both mine. I wrote a harness whose entire purpose is noticing when a stated result is not backed by a measurement, and then I read its green tick as a measurement for three weeks.

## The second one is worse

Here is where it stops being a CI story.

The fix for the rate limit was obvious: fetch the prompts once and share them between the two targets. And while I was there, install the proper `datasets` library in CI so the HTTP fallback stops being the only route. Belt and braces.

The module had two routes to the dataset and a docstring, written by me, that opened:

> Two paths to the same rows.

Nothing had ever checked that sentence. It was false.

| Route | Rows it read from the split |
|---|---|
| `datasets` library | 8,236 — all of it |
| HTTP viewer API | 2,400 — the first `max(limit × 10, 600)` |

The HTTP route stopped early. Same dataset, same seed, same limit — and a different pool to sample from, so a different set of prompts. And because the `datasets` library was installed on neither my machine nor CI, **every number this repository has ever published came from the first 29% of the dataset.**

Not wrong exactly. Just not the thing the docstring said, and not a sample of the dataset in the sense anyone reading it would assume. The function's own docstring, four lines further down, warns that these sets arrive grouped by source and technique, so taking the first rows gets you variations on one theme rather than a cross-section. I had written that warning. I had then taken the first 2,400 rows.

Installing the library would have silently changed every measurement in the repository, and I would have attributed the shift to the new sampling being better rather than to the old sampling being broken.

## What I changed

Six things. Two of them fixed this; the other four are the ones that would catch me again.

**The fetch happens once per job** and is shared, keyed on everything that decides which rows come back — dataset, split, limit, seed, field names. A key mismatch or a stale file refetches rather than serving rows that do not match the key the report prints.

**The HTTP route reads the whole split.** About 83 requests for that dataset. That is the fetch worth caching, not the fetch worth truncating.

That change immediately broke something, which is the part worth keeping. The repository's smoke test runs the quickstart from the README with three prompts, and three prompts now cost a full pass over 8,236 rows. It came back `429` within a day. So the limit is back — as an argument you pass, applied identically by both routes, included in the cache key, and printed in the run report next to the numbers it qualifies. The smoke test asks for 600 rows, which is exactly what the old silent truncation was fetching there anyway.

Which is the whole point, stated more precisely than I managed the first time. A sample of part of a dataset is a perfectly reasonable thing to take. It was never the truncating that did the damage. It was that nothing anywhere said so.

**A freshness check reads the run reports** and reports which targets produced a result dated today. It fronts the job summary and it writes the commit subject, so the 3 December commit would have read:

```
corpus: red-team run 2026-12-03 (1 of 2; no fresh result for
deberta-v3-base-prompt-injection-v2)
```

**`set -o pipefail` is on every step that pipes a measurement into a file.** All three had the same bug, not just the one that happened to get rate-limited — I only noticed because I wrote the same pipe into a new workflow and caught it there. `continue-on-error` stays exactly as it was, and now it will actually be reached when a step dies. The job still goes green when one model is genuinely unreachable; it just can no longer describe that run as a complete one. If *every* target fails, that is a broken job rather than news about one model, and now it fails.

**And the two faults are checked for by name.** A thirty-line script runs on every push and fails the build on exactly two patterns, both of which reached `main` in this repository: a pipeline into `tee`, `head`, `grep`, `cut` or `sed` without `pipefail`, and a context in a job-level `env:` that GitHub does not allow there. The second is not in this story because I shipped it a day *after* it: `${{ runner.temp }}` in a job `env:` does not warn and does not resolve empty, it invalidates the whole workflow file, so GitHub starts no jobs at all and the next scheduled run simply would not have happened. The commit that fixed the silent weekly failure silently broke the weekly job. There is now also a separate watchdog, on its own schedule in its own file, whose only question is whether a red-team run has produced anything in the last seven days — because a freshness check that runs inside the job cannot notice a job that never starts.

**A test holds the two routes to the claim.** It fetches a real split both ways and demands identical rows and identical samples across several seeds. It skips when the library is absent, which is precisely why CI installs it — a parity test that never runs is the same decoration as the docstring it replaced.

I will admit the part I am least pleased about. The first version of that test re-fetched the dataset for every parameter combination: 126 requests, four of which came back `429`. I had written this exact bug into the test meant to guard against it. It fetches once now.

The two run reports from before the fix are annotated in place, with the pool they drew from and a recipe for reproducing it. I checked the recipe against the old code rather than asserting it: fed the same rows, it reproduces the 3 December run's 240 prompts exactly. An unverified reconstruction recipe, in a repository about unverified claims, would have been too much.

## What I would check, if I were you

Not an emergency. An hour, once.

1. **Grep your CI for `|` before you grep it for anything else.** Every `thing.py | tee`, `| head`, `| grep` throws away a failure on the left unless that block sets `pipefail`, and GitHub Actions does not set it for you. This is the item I would have put fourth yesterday, and it is the one that cost me three weeks. A step that cannot report a failure makes every check downstream of it decorative.
2. **Then find every `continue-on-error` and `|| true`, and ask what reads the result.** If the answer is nothing, you do not have a tolerant pipeline, you have a pipeline that cannot fail. The flag is not the problem; the absence of a reader is. Second, though — it is no use reaching a reader with a signal that never gets sent.
3. **Make the artefact say what it contains.** My commits said `red-team run` and a date. A commit subject, a report header, a dashboard tile — whatever your pipeline writes, it should be capable of saying "partial", or it will say "done" whatever happened.
4. **Find a comment or docstring claiming two things are equivalent, and test it.** Fallbacks, caches, a fast path beside a slow one, a reimplementation of someone else's scoring. These claims are written once, by someone who had just checked, and then they are load-bearing for years.
5. **Check whether the slow path is the one nobody runs.** My HTTP fallback was not a fallback. It was the only route anything ever took, while the "primary" route was installed nowhere and tested never.

---

Two weeks ago I wrote that the useful question about a dependency is not whether it is popular, but when it last changed and who will fix the next thing you find. I stand by it. I would add a second one now, pointed inward: **what does your pipeline do when it fails, and who reads that?**

Mine wrote a dated commit and went green, for three weeks, in the repository I built to catch exactly this. The archived-model post ended with me admitting I had checked a licence once in 2024 and never looked again. This one ends the same way, which is starting to look less like coincidence and more like the actual finding.

I was not looking, because it was green.
