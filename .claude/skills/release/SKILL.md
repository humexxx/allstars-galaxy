---
name: release
description: Ship Allstars Galaxy to production - merge to develop, release develop to main, merge the release-please pull request, sync the version back and verify the deployment. Run only when the owner asks to deploy.
disable-model-invocation: true
---

# Release

Production deploys from `main`. Versions and the changelog are written by
release-please from the Conventional Commits; nobody edits them by hand.
`CLAUDE.md` → *Commit messages & releases* has the reasons.

Before any write to GitHub: `gh api user --jq .login` is the account this
repository expects.

1. **Branch → `develop`.** The pull request has been through the `pre-merge`
   skill and CI is green. `gh pr merge <n> --merge`.
2. **`develop` → `main`.** Open it titled `release: <what ships>`, with a short
   list of what users get. Wait for CI. `gh pr merge <n> --merge`.
3. **The version pull request.** release-please opens
   `chore(main): release x.y.z` within a minute. It gets no CI run (it is
   opened by the workflow's token); its Vercel build must pass. Merge it: that
   tags the commit and cuts the GitHub release.
4. **Sync back.** Open `main` → `develop` titled
   `chore(release): sync vx.y.z back to develop`, wait for CI, merge. Without
   it the next version is computed from a stale one.
5. **Verify.** The newest Production deployment is the tagged commit and its
   status is `success`:

   ```bash
   gh api "repos/{owner}/{repo}/deployments?environment=Production&per_page=1" --jq '.[0] | "\(.id) \(.sha[0:7])"'
   gh api "repos/{owner}/{repo}/deployments/<id>/statuses" --jq '.[0].state'
   ```

   The public site answers 200. Say plainly what was not exercised: nothing
   signed-in is checked from here.

Use merge commits throughout, never squash: release-please reads the
individual commits. Never merge with a red check, and never apply a migration
as part of a release without the owner's yes (see `database-migration`).
