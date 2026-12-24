---
name: step-explainer
description: Use when a step of a week's plan is finished and about to be committed in shopping-cart-pro (the user says "commit", "commit and move to step N", or a step's tests pass), or when asked to write or redo the explainer for a step. Writes the step's HTML explainer into docs/steps/, adds it to the index, publishes it as an artifact, and commits it on the step's own branch (week-NN/step-NN-<slug>), tags it, merges it into the week branch and pushes both.
---

# Step explainer

Every step of a week is built on its own branch and gets one self-contained HTML page that explains what changed, how it works technically, and why it's useful. The page is committed **in the same commit as the step's code** and the commit is tagged, so the user can later open any step and see both the explanation and the exact code.

The reader is the user, who is learning: explain the why, use the project's real code, and keep it accurate.

## Branches: one per step

Every step is built on its own branch, so the user can see exactly what one step changed.

- **Week branch:** `week-NN-<topic>`, for example `week-01-production-basics`. It collects the week's steps and is merged into `main` at the end of the week.
- **Step branch:** `week-NN/step-NN-<short-slug>`, for example `week-01/step-05-atomic-cart`. Use the same slug as the page.
  - It starts from the week branch when the step starts.
  - It holds the step's commits: code, tests, docs and the explainer page.
  - It is never deleted. Keeping it is the point.
- **Finishing a step:** merge it into the week branch with `git merge --no-ff`. The merge commit marks where the step landed.
- **Tags:** tag the step branch's last code commit `week-NN-step-NN`. The branch README is one commit after the tag.
- **Steps run in order.** Each step branch starts from the week branch after the previous step was merged.

## Where things go

- Page: `docs/steps/week-NN/step-NN-<short-slug>.html`, for example `docs/steps/week-01/step-05-atomic-cart.html`. Use the step number from the week note's Plan list.
- Index: `docs/steps/README.md`. Add one row per step, in order: week, step, title, the page link, the branch, the tag, the problems it fixes (`#n` from ROADMAP.md), and the artifact link.
- Tag: `week-NN-step-NN`, for example `week-01-step-05`, a lightweight tag. These sit alongside the `week-NN` and `phase-N` tags.

## When

1. **Starting a step:** from an up-to-date week branch, run `git switch -c week-NN/step-NN-<slug>`. Do all the step's work there.
2. **Finishing it:** when the code and tests are done and pass and the user has asked to commit:
   - Write the page, publish it as an artifact (see Publish below), and add its index row with the artifact link.
   - **Show the changes and wait.** In the message itself, list every changed file with one line on why, and show the changed content: diffs of existing files, full content of new ones (a summary and a link for docs, lockfiles and the page). Say what will be committed, tagged, merged and pushed, and stop until the user approves. A "commit" said before they saw the changes doesn't count. If a file changes after approval, show that change again.
   - Commit everything on the step branch. The message names the step, in the usual style plus the attribution line.
3. **Landing it:**
   - Run `git tag week-NN-step-NN` on the step branch's tip.
   - Run `git switch week-NN-<topic>`, then `git merge --no-ff week-NN/step-NN-<slug>`.
   - Run the tests again on the week branch.
   - Then give the step branch its own README (see Branch README below).
4. **Pushing:** push the step branch, the week branch and the tag, for example `git push origin week-NN/step-NN-<slug> week-NN-<topic> week-NN-step-NN`. The user has asked for every step branch to be pushed. Force-push only if the user asks.
5. **Reporting:** give the user the commit, the branch, the tag and the artifact link.

If the user asks for the commit without the page, ask once whether to skip it for this step. Don't skip it silently.

**End of the week:**
- Merge the week branch into `main` and tag `main` `week-NN`. Tag `phase-N` too if the phase ends.
- Push `main` and the tags.
- Keep the week and step branches.
- After the merge, give the week branch its own README too: one table row per step, linking to the step branches.

## Branch README

On GitHub, each step branch opens with a README about that step only. `main` keeps the README for the whole project.

- Write it with the step and show it in full with the other changes, before asking for approval.
- Commit it **after** the step is merged and tagged: `git switch week-NN/step-NN-<slug>`, replace `README.md`, commit "README for this branch: <title>", and push the branch. Never merge that commit: it would replace the project's README.
- The step's own code commit still updates the project README (features, test count), as before.
- Sections: title; week and step, and the problems it fixes; a note linking to the README on `main`; a short summary; The problem; How it works; What changed in the code (a table of files, a short key excerpt, a compare link between the previous tag and this one); Benefits; Proof; Limits; Try it; links to the previous and next step branches.
- Use plain words and only this branch's change. Every file link must exist on the branch, and every number must come from the week note or a real run.
- Add a "Next" link to the previous step's branch README in the same push.

## What the page contains

Read the diff (`git diff`, plus new files), the step's section of the week note, and the tests before writing. Every number and result must come from a real run in this session or the transcript. If something wasn't measured, say so; never round a guess into a fact.

Sections, in this order:

1. **Title and conclusion.** A title saying what the step achieves, then two or three sentences: the problem, the fix, and how it was proved.
2. **Expected and delivered.** A short table:
   - the step's goal as the week note's plan states it
   - what was expected to change, and what actually changed
   - any difference, and why: a scope cut, a surprise, a follow-up
3. **The picture.** One inline-SVG diagram of the mechanism, usually a before/after (a request's path, a sequence of two clients, middleware order, a state machine). Draw the difference, label the arrows.
4. **What was wrong or missing.** The baseline behaviour, with the ROADMAP problem numbers and a short excerpt of the old code (`git show <previous commit>:<file>`).
5. **What changed.** A table of files and what each now does, then the key code excerpts, shortened and commented. Explain each library or MongoDB or Express feature the first time it appears.
6. **How it works technically.** The mechanism step by step, the edge cases and why each is handled the way it is.
7. **Why it's useful.** What it protects against in production, who would notice without it, and what it costs (performance, complexity, limits). Note what is still not solved and which later phase covers it.
8. **Proof.** The tests added (file, count, what they check), whether they were seen failing on the old code, and the live check done (for example curl output, the browser, logs).
9. **Run it yourself.** The commands to run and what to observe.
10. **Lessons and mistakes.** Gotchas hit while building it: symptom, cause, fix.
11. **Footer.** Week, step, the step branch (`week-NN/step-NN-<slug>`), the tag name, and the date.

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

- Commit or push changes the user hasn't been shown and approved.
- Put `.env` values, tokens or real user data in the page.
- Edit `c:\project\nodejsBasic`.
- Claim a test failed on the old code unless it was run against the old code.
