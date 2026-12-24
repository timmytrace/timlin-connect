---
title: Nothing Found Is Not Nothing There
excerpt: On 5 December I published a post about a CI job that went green for three weeks without measuring anything. Within three days I had found four more checks in the same repository that passed without looking — including the check I had just written to catch the first one.
category: Research
date: 2026-12-23
author: Timilehin Owolabi
authorRole: Founder & CEO
image: /gateway-demo/dashboard-overview.png
featured: true
takeaways:
  - A passing check and an absent check are indistinguishable from the outside. Both are green. If a check cannot report "I was unable to look", then sooner or later it will be unable to look and will report success instead.
  - Do not assume a tool signals an empty result. grep exits 1 when it matches nothing and pytest exits 5 when its filter selects no tests, so both tell you. git log -S exits 0 with no output whether the string was never committed or there is no history to search. I checked all three rather than guessing, and one of my drafts of this post was wrong before I did.
  - A check that runs inside the thing it checks cannot report that the thing never started. It needs to be somewhere else, on its own schedule, in its own file.
  - A fix landing is a change like any other. The first run of mine that actually worked overwrote the two reports that a committed caveat pointed at, so a published claim went stale on a success — where nothing at all was watching.
---

On 5 December I published [a post](/blog/green-does-not-mean-measured) about my weekly red-team job going green for three weeks while measuring the detector it was pointed at once. The mechanism turned out to be a shell pipe: the runner died, `tee` succeeded, the step was recorded as a success, and nothing downstream could tell.

I corrected that post the same day, because my first version blamed the wrong thing. Then over the next three days I found four more checks in the same repository with the same property, one of which was the check I wrote to catch the first one.

Four is enough to stop calling it a bug.

## The property they share

None of these were failures. Every one of them was a check that **passed without looking**, and from the outside a check that looked and found nothing is identical to a check that could not look. Both are green. Both print nothing alarming. Both go in the commit log as a day's work.

The four arrived by four different routes, which is why I had no single fix for them.

## One: the pipe

Covered in the last post, so briefly. The step ran:

```
python suffix_evasion/runner.py --write | tee classifier.txt
```

A pipeline exits with its last command's status. `tee` had a file to write and wrote it. GitHub Actions runs `run:` blocks under `bash -e`, which stops on an error but does not imply `pipefail`. The runner's crash never reached Actions, so the step was a success — and the 3 December run log contains no error line anywhere, which is how I know the `continue-on-error` on that step was never even consulted.

The step's exit status answered a question nobody had asked: *did `tee` work?*

## Two: the check I wrote to catch the first one

This is the one that made me write this post.

Fixing the above left a committed caveat stranded, in a way I will come back to. The repair was to point the caveat at where the evidence had gone — git history — and then, because this repository's whole premise is that a claim with no test behind it is decoration, to add a test that the pointer resolves:

```python
found = subprocess.run(
    ["git", "log", "-S", "sampling_note", "--oneline", "--", "corpus/runs/"],
    cwd=root, capture_output=True, text=True,
)
assert found.stdout.strip()
```

Passed locally. Failed on all three Python versions in CI:

```
AssertionError: the note tells the reader to run `git log -S sampling_note
-- corpus/runs/` and that search finds nothing.
assert '' = CompletedProcess(args=['git', 'log', '-S', 'sampling_note',
  '--oneline', '--', 'corpus/runs/'], returncode=0, stdout='', stderr='')
```

`actions/checkout@v4` clones at `fetch-depth: 1`. There was no history to search. `git log -S` exits **0** with empty output whether the string was never committed or the commits simply are not in the clone, and those two facts are the opposite of each other.

So: a test written specifically to stop a claim going unverified, which in CI could only ever have reported "I cannot see the answer" as "the answer is no". It failed loudly, which is the one thing it got right — had I written the assertion the other way round, it would have passed in CI forever while verifying nothing.

I did not know off the top of my head which tools distinguish the two cases, so I measured instead of guessing:

| Command | No match | Signals it? |
|---|---|---|
| `grep -c absent` | exit 1 | yes |
| `pytest -k no_such_test` | exit 5 | yes |
| `git log -S never_committed` | exit 0 | **no** |

`grep` and `pytest` get this right, and I want to say so plainly, because the lazy version of this post is "never trust an exit code" and the lazy version is wrong. Most tools are careful here. The point is that you cannot assume it, and an earlier draft of this very post claimed `pytest -k` with a typo'd filter exits 0. It does not. I checked because of everything above, and the table is the only reason that sentence is not in the published version.

## Three: a watchdog that could not see what it watched for

The red-team job runs Thursday. The watchdog that notices if it did not produce anything runs Friday, from its own file, on its own schedule — because a freshness check *inside* a job cannot report that the job never started. That part I had right.

The window was wrong. A healthy week leaves the newest report one day old, on the Friday after the Thursday run. A single missed Thursday leaves it eight days old. The script's default was eight.

So a missed week was inside the acceptable window. The watchdog ran, passed, and printed:

```
OK - last report 2026-12-03 (2d old), within 8d
```

I corrected the default to seven and shipped it, and it kept passing eight, because the reasoning lived in the Python docstring and the number lived in a line of YAML, and I had changed one file. The live run went on cheerfully reporting `within 8d`. There is now a test that parses the workflow file and fails if it passes a window looser than the one the script argues for, which I verified by putting the eight back and watching it go red.

A check whose pass condition includes the failure state is not a weak check. It is a green light wired to nothing.

## Four: a claim broken by a success

Here is the stranded caveat from earlier.

`corpus/confirmed.json` carries a standing note for anyone reading the bypass corpus: entries with a `first_confirmed` date before 5 December were measured on the truncated prefix, not the whole dataset. It ended by telling the reader where the details were — "`corpus/runs/*.json` carries the full annotation and the recipe for reproducing it." True when written. Both reports had been annotated in place.

Then the first red-team run to complete since all of this was fixed ran for ninety-five minutes, succeeded, measured both guardrails on the full 8,236-row split, and **overwrote both reports**. A run report holds one measurement, not a history. The annotation went with them.

The caveat is still load-bearing — the twelve confirmed entries are dated 18 November, before the fix — so this was a live warning with a dangling pointer. And it broke on a success. Not on a failure, not on a rate limit, not on anything that produces a notification. The fix working was the event that invalidated the claim, and there is no alert anywhere for that.

It now points at `git log -S sampling_note -p -- corpus/runs/`, which is where the annotation actually lives, and the test from section two holds it there. CI checks out with `fetch-depth: 0` so that test runs rather than skipping, because a check that skips where it matters is the same decoration as the docstring that started all of this.

## The one I got right, which is the irritating part

In the middle of that same watchdog is this:

```python
def last_workflow_run(repo, workflow, token):
    """
    Deliberately forgiving: a watchdog that fails on a network blip and
    takes the weekly job's alerting down with it has reproduced the
    problem it was built to catch. An unreachable API downgrades the
    diagnosis, never the staleness verdict, which needs no network at all.
    """
```

An unreachable API prints to stderr, returns `None`, and the verdict function then says *"no runs the API will admit to… treat this as NEVER STARTED"* rather than quietly concluding everything is fine. It separates "I asked and the answer is nothing" from "I could not ask", and it says which.

I wrote that comment, and then in the same two days shipped four violations of the principle it states. So this is not a knowledge problem, and a blog post will not fix it either. What fixes it is the check being somewhere a machine looks, which is the only thing sections two, three and four now have in common.

## What I would check, if I were you

An hour, once, same as last time.

1. **Find every place in CI where you treat silence as good news.** A search that returns nothing, a diff that shows nothing, a log with no errors in it. For each one, ask what the output looks like when the thing being searched is not there at all. If that looks the same, you have a green light wired to nothing.
2. **Check the exit code rather than assuming it.** It took four commands and two minutes to build the table above, and it corrected a claim I was about to publish. `grep` and `pytest` are careful; `git log -S` is not; your language's test runner may exit 0 on an empty selector and I would not guess which.
3. **Look at your skips.** `374 passed, 1 skipped` is a line I read as success for weeks. A skip is a check that did not run, printed in the same breath as the ones that did. Mine was a test needing an optional library — so CI now installs that library on purpose, which is the only reason the test is worth having.
4. **Ask of every check: can this report that it was unable to look?** If not, it will eventually be unable to look, and you will read that as a pass.
5. **Ask what watches for your fixes landing.** Mine broke a published claim by working. Every monitor I own is pointed at failure.

---

The last post ended with me admitting I was not looking, because it was green. I had the diagnosis slightly wrong there too, and I would rather correct it here than leave it.

Green was not what stopped me looking. The problem is that in all four of these, looking and not looking produced exactly the same colour — and the only reason I know about any of them is that I happened to be elbow-deep in the code for an unrelated reason when each one surfaced. That is not a process. Three of the four are now checked by something that runs whether I am curious that day or not, which is the only version of this that scales past my attention span.

The fourth one, I want to be honest about: nothing yet watches for a fix quietly invalidating a claim. I do not know what that check looks like.
