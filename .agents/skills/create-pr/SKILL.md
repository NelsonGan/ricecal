---
name: create-pr
description: Create a pull request or rewrite an existing PR description with a one-line summary, plain-language changes, verification evidence, and possible regression risks. Use when asked to open a PR or improve its title or description, and after every push to a branch with an open PR.
---

# Create a PR

Write for a reviewer who has not seen the conversation. Describe the final change in plain English, with short sentences and no jargon in the summary or change bullets.

The description is a snapshot of the branch as it is now, never a changelog. After every push to an open PR, rewrite the whole body with this skill:

- Start again from the full diff against the base. Do not patch the old body or describe only the latest push.
- Recapture each screenshot, GIF or video of a screen the push changed, and drop evidence of states that no longer exist.
- Each verification result is the final result on the final code: rerun the checks the push affects. No review rounds, "after the review fixes", "this round" or what an earlier version did; that history lives in commits.

## Prepare

- Read the repository instructions and any PR template. Inspect the branch, working tree, full diff against the target branch, and existing PR before writing.
- Review the actual changes and available verification results. Run the checks required by the repository for code changes; when only rewriting a description, reuse verified results for the same code and identify any gaps.
- When creating a PR, commit only the intended changes, follow the repository's branch and commit conventions, and push the branch. Preserve unrelated work. When rewriting a PR, update that PR instead of opening a duplicate or making unrelated code changes.

- For analytics or RevenueCat integration changes, apply `maintain-analytics-tracking`, synchronize the canonical README tables, run the inventory test, and report dashboard verification and any remaining app-release or ingestion gap.

## What the merge ships

This repo holds every RiceCal component, and a merge to `main` ships different
things depending on the paths the diff touches. Say which ones apply, in plain
words, wherever the reviewer will look before merging:

- `apps/mobile`, `apps/supabase/functions/_shared`, `packages/` or anything else
  not listed below:
  `deploy.yml` sends an over-the-air update to TestFlight (`beta`) at once and
  to every store install an hour later, when `apps/mobile/fingerprint.json`
  matches a store build. A native change (the fingerprint moved) sends no
  update and ships with the store builds from that merge.
- `apps/supabase/**`: the Supabase integration applies the migrations and
  redeploys every edge function. Outside `functions/_shared` it sends no update.
- Markdown anywhere, `.github`, `.githooks`, `.agents`, `.claude`, `.codex`
  and the root `scripts/`: a merge of only these sends no update
  (`NON_APP_PATHS` in `deploy.yml`).
- `apps/cloudflare/**`: `cloudflare.yml` applies the D1 schema, then deploys the
  Workers.
- `apps/web/**`: the **Web** workflow (`web.yml`) checks, builds and deploys
  ricecal.app.
- `apps/app-studio/**`: the **App Studio** workflow (`app-studio.yml`) tests
  and builds it, and nothing deploys. Store assets change only when someone
  uploads them.

A push to main that changes the app also uploads both platforms to TestFlight
and Google Play production review; one that sends no update for its paths builds
nothing. A PR that spans several of these ships each one, and the order matters when one
reads what another writes (README, *Deploying*).

## Description

Start with one sentence explaining what the PR achieves. No Summary heading is needed. Then use these sections, with a blank line before each list:

### What changed

- Describe each meaningful change or fix as a straightforward bullet about behavior or outcome.
- Group related work. Avoid a file-by-file inventory, implementation names, acronyms, and narration of the development process.

### Verification

- State what was actually tested, where, and the result. For mobile apps, name the platform/device or simulator and whether the backend was local, staging, or production when relevant.
- Include useful evidence: screenshots or recordings for visible changes when available, test results, or a short description of the flows checked. Include before/after images only if both were captured.
- For a UI change, put the generated mockup it was built from beside the final screenshot, with a line on what was taken from it and where the build departs.
- **Upload images and videos as GitHub attachments with `gh`'s `--attach`; never commit them.** Save captures in `.github/pr-assets/<topic>/` (one kebab-case folder per PR, ignored by git) or anywhere outside the repository. Reference each one in the description by its local path, `![Diary after the fix](.github/pr-assets/diary-water-row/after.png)`, and pass the same path to `--attach` on `gh pr create`, `gh pr edit` or `gh pr comment`: `gh` uploads the file and rewrites the reference to its GitHub URL. Repeat `--attach` per file (up to 50 per command). Only a Markdown `![alt](path)` reference is rewritten: an HTML `<img src="path">` (used to set a width) keeps its local path while the file is appended at the end, so attach first and then put the returned URL in the tag. A file the description does not reference is appended at the end, with the text after `#` as its alt text (`--attach './after.png#Alt text'`).
- To add screenshots to an existing PR, run `gh pr edit <number> --body-file <file> --attach <path> …` with the full new description; without `--body-file`, `gh pr edit --attach` appends the images to the current one. If some uploads fail, `gh` still updates the PR with the ones that worked and exits non-zero: read the description back (`gh pr view <number> --json body`) and confirm every image became a `https://github.com/user-attachments/...` URL and none is still a local path.
- Only images and videos can be attached. Put other evidence (measurements, logs, test output) in the description as text: a table, a code block, or a collapsed `<details>` block when it is long.
- Never commit PR evidence, under `.github/pr-assets/` or anywhere else (a `docs/` folder, an app's `assets/`): committed evidence once made every clone 101 MB bigger. For the website or the App Studio, a screenshot of the dev server is enough. For the website, show a phone width too, and both colour schemes when styling changed; a phone width needs the T3 preview tools, since headless Chrome never renders narrower than 500 px.
- Link or embed only evidence that a PR reviewer can access. Local filesystem paths do not work on GitHub. Do not invent attachments, expose private account data, or claim unrun checks passed. If an image cannot be attached, report the observed UI checks instead.
- Call out relevant untested platforms or paths. Distinguish automated checks from manual verification and pending CI.

### Possible regression risks

- Name concrete existing behavior that could break because of this diff, plus the checks that reduce the risk or any remaining gap. Use plain language.
- Keep this proportional to the change. For instructions-only work, say there is no app behavior change and identify any workflow risk if relevant. Do not claim zero risk for app changes or list unrelated hypothetical problems.

Add another section only when needed for a reviewer to make a decision, such as a required app rebuild, release order, data change, or follow-up. Explain technical requirements in everyday language; keep precise commands or identifiers in verification or release notes only where useful.

## Publish and verify

Use a concise title about the result. End the body with `<!-- describes <sha> -->`, the full SHA of the commit you just pushed: `node .github/scripts/check-pr-body.mjs <number>` and the PR title and description CI check fail while it names an older commit, on wording about review rounds, on an image that is not an uploaded attachment, and on a table row with the wrong number of cells. Write the exact body to a temporary file and use `gh pr create --body-file` or `gh pr edit --body-file`, or pass a structured body to an available tool. Existing authorization to create or update the PR is sufficient; the skill does not authorize merging, deploying or pushing an over-the-air update (AGENTS.md).

Read the published title and body back to verify formatting, links, and accuracy. Return the PR link.
