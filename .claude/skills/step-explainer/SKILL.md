---
name: step-explainer
description: Use when a step of a week's plan is finished and about to be committed in shopping-cart-pro (the user says "commit", "commit and move to step N", or a step's tests pass), or when asked to write or redo the explainer for a step. Writes the step's HTML explainer into docs/steps/, adds it to the index, publishes it as an artifact, and commits it with the step's code plus a step tag.
---

# Step explainer

Every finished step of a week gets one self-contained HTML page that explains what changed, how it works technically, and why it's useful. The page is committed **in the same commit as the step's code** and the commit is tagged, so the user can later open any step and see both the explanation and the exact code.

The reader is the user, who is learning: explain the why, use the project's real code, and keep it accurate.

## Where things go

- Page: `docs/steps/week-NN/step-NN-<short-slug>.html`, for example `docs/steps/week-01/step-05-atomic-cart.html`. Use the step number from the week note's Plan list.
- Index: `docs/steps/README.md`. Add one row per step, in order: week, step, title, the page link, the tag, and the problems it fixes (`#n` from ROADMAP.md).
- Tag: `week-NN-step-NN` (for example `week-01-step-05`), a lightweight tag on the step's commit. These sit alongside the existing `week-NN` and `phase-N` tags.

## When

1. The step's code and tests are done and pass, and the user has asked to commit.
2. Before committing, write the page, update the index, and stage both with the step's code.
3. Commit with a message that names the step (the usual style plus the attribution line), then run `git tag week-NN-step-NN`.
4. Publish the page as an artifact, see the Publish section below, and give the user the link with the commit result.

If the user asks for the commit without the page, ask once whether to skip it for this step. Don't skip it silently.

## What the page contains

Read the diff (`git diff`, plus new files), the step's section of the week note, and the tests before writing. Every number and result must come from a real run in this session or the transcript. If something wasn't measured, say so; never round a guess into a fact.

Sections, in this order:

1. **Title and conclusion.** A title saying what the step achieves, then two or three sentences: the problem, the fix, and how it was proved.
2. **The picture.** One inline-SVG diagram of the mechanism, usually a before/after (a request's path, a sequence of two clients, middleware order, a state machine). Draw the difference, label the arrows.
3. **What was wrong or missing.** The baseline behaviour, with the ROADMAP problem numbers and a short excerpt of the old code (`git show <previous commit>:<file>`).
4. **What changed.** A table of files and what each now does, then the key code excerpts, shortened and commented. Explain each library or MongoDB or Express feature the first time it appears.
5. **How it works technically.** The mechanism step by step, the edge cases and why each is handled the way it is.
6. **Why it's useful.** What it protects against in production, who would notice without it, and what it costs (performance, complexity, limits). Note what is still not solved and which later phase covers it.
7. **Proof.** The tests added (file, count, what they check), whether they were seen failing on the old code, and the live check done (for example curl output, the browser, logs).
8. **Run it yourself.** The commands to run and what to observe.
9. **Lessons and mistakes.** Gotchas hit while building it: symptom, cause, fix.
10. **Footer.** Week, step, branch, the tag name, and the date.

## Look

Match `docs/steps/week-01/step-05-atomic-cart.html`, the reference page, so the series reads as one set:
- Overpass and Overpass Mono from Google Fonts.
- The same CSS variables: ground `#fbfbf2` and night `#0d1c24`, sea bands `#bfe3ee`, brown `#a8551b` for "before" or broken, and magenta `#d6127e` for "after" or fixed.
- `light-dark()` colours, alternating plain and sea bands, `.two` columns that stack under 760px, and `.stack` tables on phones.

Copy its `<style>` block and adapt it. Keep the page self-contained: no external scripts, and no images except inline SVG. Include `<meta name="claude:search">` after the `<title>`. Before publishing, check that no diagram label overlaps a line or box.

## Publish

Publish the file with the artifacts tools, for a private link the user can open. Call the `guide` tool's `pages` topic first if it hasn't been read this session.
- Use `publish_files` from its path in the repo, with title "Week N Step M: <title>" and icon `code`.
- If `publish_files` refuses the path, send the same HTML with `publish_version`.
- Rewriting a step's page later: republish to the same artifact if its slug is in the index; otherwise create a new one.

Put the artifact link in the index row, then amend nothing: if the link is added after the commit, it goes into the next step's commit.

## Never

- Put `.env` values, tokens or real user data in the page.
- Edit `c:\project\nodejsBasic`.
- Claim a test failed on the old code unless it was run against the old code.
