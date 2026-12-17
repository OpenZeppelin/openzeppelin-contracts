---
name: backport-to-rc
description: Cherry-pick commits from master onto the latest release-vX.Y branch while it is in release-candidate mode, test them, and push after confirmation. Use only when the user runs /backport-to-rc.
disable-model-invocation: true
argument-hint: '[PR numbers or commit SHAs to pick, e.g. 6943 6950]'
---

# Backport master commits to the release candidate branch

Goal: bring the release branch up to date with the `master` commits that should ship in the final release, without touching the user's main checkout.

Arguments (optional): `$ARGUMENTS`: PR numbers (`6943`, `#6943`) or commit SHAs to pick. If none are given, propose candidates (step 3) and ask.

## 1. Locate the upstream remote and the release branch

Don't assume the upstream remote is called `origin`. Use the remote whose fetch URL is `OpenZeppelin/openzeppelin-contracts`:

```bash
UP=$(git remote -v | awk '$3 == "(fetch)" && tolower($2) ~ /github\.com[:\/]openzeppelin\/openzeppelin-contracts(\.git)?$/ { print $1; exit }')
git remote get-url --push "${UP:?}"   # must point at OpenZeppelin/openzeppelin-contracts
```

If no remote matches, stop and ask. If its push URL doesn't point at `OpenZeppelin/openzeppelin-contracts` (for example, it is set to `no_push` on purpose), carry on, but ask at step 6 how the user wants to push.

```bash
git fetch "${UP:?}" --prune
REL=$(git branch -r --list "${UP:?}/release-v*" | sed "s#^ *${UP:?}/##" | sort -V | tail -1)
git show "${UP:?}/${REL:?}:.changeset/pre.json"   # must exist with "mode": "pre"
git show "${UP:?}/${REL:?}:package.json" | jq -r .version
```

If `pre.json` is missing or its mode isn't `pre`, the release is final. Stop and tell the user: backports to a released branch are a patch-release decision, not this workflow.

The release's milestone is `X.Y`, taken from `$REL` (`release-v5.8` → `5.8`).

## 2. Work in a separate worktree

The user often keeps private files staged in the main checkout, and may have tests running there. Never switch branches in the main checkout. Use a throwaway worktree:

```bash
WT=$(mktemp -d)/release
git worktree add -q --detach "${WT:?}" "${UP:?}/${REL:?}"
git -C "${WT:?}" submodule update --init
```

The worktree is detached, so it works even if `$REL` is checked out elsewhere, and it never moves the local `$REL` branch. Step 6 pushes `HEAD` straight to `$UP/$REL`.

Shell variables don't persist between Bash calls. In every later command, use the literal values of `UP`, `REL` and `WT`, or set them again first. The commands below use `${VAR:?}` so that they fail instead of running with an empty value. Never run a command with `WT` empty: `git -C ""` and `cd ""` act on the main checkout.

The submodules under `lib/` start out empty in a new worktree. The Solidity tests import `forge-std` through `remappings.txt`, so the build fails without them.

Dependencies must match the release branch, not the main checkout. Reuse the main checkout's `node_modules` only if the lockfiles are identical:

```bash
if git show "${UP:?}/${REL:?}:package-lock.json" | cmp -s - "$(git rev-parse --show-toplevel)/package-lock.json"; then
  ln -s "$(git rev-parse --show-toplevel)/node_modules" "${WT:?}/node_modules"
else
  (cd "${WT:?}" && npm ci)
fi
```

From here on, if the skill stops before step 7 (conflict, unsigned commit, failing tests, user declines), follow "If the skill stops" at the end.

## 3. List candidates

```bash
git cherry -v "${UP:?}/${REL:?}" "${UP:?}/master"
```

Lines starting with `-` are already on the release branch as patch-equivalent cherry-picks. Lines starting with `+` are not.

`git cherry` compares patch-ids. A patch-id ignores whitespace, and it changes when a cherry-pick needed conflict edits. So also compare the release branch's PR numbers:

```bash
git log --format=%s "$(git merge-base "${UP:?}/${REL:?}" "${UP:?}/master")..${UP:?}/${REL:?}" | grep -o '(#[0-9]*)$'
```

Flag a `+` commit whose PR number appears there: it was probably picked with edits. Also flag a `-` commit whose PR number doesn't appear there: it matched some other change.

For each `-` commit whose PR number does appear, check that its release counterpart is identical, including whitespace. Compare verbatim patch-ids, which don't ignore whitespace (git ≥ 2.39):

```bash
git show <master-sha> | git patch-id --verbatim
git show <release-sha> | git patch-id --verbatim   # first field must match
```

Flag the commit if they differ. Whitespace can change behavior, for example inside a string literal.

For each flagged commit, show `git range-diff` or the diff of the two commits and ask the user. Otherwise ignore `-` commits.

For each `+` commit, get the milestone of its PR:

```bash
gh pr view <N> --repo OpenZeppelin/openzeppelin-contracts --json milestone -q '.milestone.title'
```

The milestone decides the recommendation:

- **Milestone `X.Y`** (this release): recommend picking.
- **Later milestone** (for example `X.(Y+1)` or `X+1.0`): not for this release. List it as such and don't pick it, even if it touches `contracts/`. During an RC, `master` also receives changes for the next minor.
- **No milestone, or an earlier one** (for example `X.(Y-1)`, left over after that release shipped): no recommendation. Show its category (below) and let the user decide.

Also sort each `+` commit into a category from its files (`git show --stat --format= <sha>`). The category is shown for information. It doesn't decide the recommendation.

- **contracts**: touches `contracts/` outside `contracts/mocks/`. This includes NatSpec-only edits, because NatSpec ships as API docs.
- **docs**: touches `docs/` or `contracts/**/README.adoc`.
- **other**: only tests, mocks, CI (`.github/`), scripts, or lint config.

Show a table (SHA, PR, title, milestone, category, already-picked?, recommendation). If `$ARGUMENTS` named the commits, check them against the table and flag any that are already picked, not on master, or milestoned for a later release.

Get explicit confirmation of the final list before cherry-picking.

## 4. Cherry-pick (oldest first)

```bash
git -C "${WT:?}" cherry-pick <sha1> <sha2> ...
```

- No `-x`. Earlier backports on release branches don't use it.
- Signing comes from the user's git config (`commit.gpgsign`). Afterwards, check that every new commit is signed: `git -C "${WT:?}" log --format='%h %G? %s' "${UP:?}/${REL:?}..HEAD"`. `G`, `U` and `E` all mean it is signed: `E` is normal for SSH signatures without `gpg.ssh.allowedSignersFile`, and `U` for GPG keys without full trust. If any commit shows another letter (`N` unsigned, `B` bad signature, `X`/`Y`/`R` expired or revoked key), stop, show it, and ask. Don't run tests or push. Keep the status letters for the step 6 summary.
- Conflicts:
  - If the only conflict is the `// OpenZeppelin Contracts (last updated vX.Y.Z) (...)` header line, resolve only that conflict by keeping the release branch's header line, and keep every other change the commit makes to the file. Never use `git checkout --ours` or `--theirs` on the file: that would drop the rest of the commit's changes. Release tooling rewrites the header anyway.
  - For any other conflict, stop, show the conflict, and ask. Don't resolve it on your own judgement. To help the user decide between picking a prerequisite and adapting the fix by hand, list the commits that touched the conflicting files and are not on the release branch, with their PR milestones:

    ```bash
    git log --oneline "${UP:?}/${REL:?}..${UP:?}/master" -- <conflicting files>
    ```

- If a picked commit adds a `.changeset/*.md`, say so (see step 6 for what that triggers).

## 5. Test only what was touched

Run only the test files the picked commits touched (never the full `npm test`), inside the worktree:

```bash
cd "${WT:?}"
npx hardhat test <touched *.test.js and *.t.sol files>   # if any
npm run test:generation                                  # if scripts/generate/ was touched
```

`npx hardhat test` runs both `.test.js` (mocha) and `.t.sol` (Solidity) files. Never run it without file arguments: that runs the full suite.

If a picked contract change came without a touched test file, find the matching `test/<same path>/<Name>.test.js` and/or `<Name>.t.sol` (whichever exist) and add them to the command.

If a picked commit changed `package.json` or `package-lock.json`, the dependencies from step 2 may be out of date: remove the `node_modules` symlink if there is one (`rm "${WT:?}/node_modules"`, without `-r`) and run `npm ci` in the worktree before testing.

Hardhat compiles every contract, so this takes a few minutes. Run it in the background and wait for it to finish before going on.

If tests fail, report the output and stop. Don't push.

## 6. Confirm and push

Show the commits that will go out (`git -C "${WT:?}" log --oneline "${UP:?}/${REL:?}..HEAD"`), their signature status letters, and the test result.

Also say what the push will trigger, because it decides whether a new RC goes out:

- The push runs the `Release Cycle` workflow (`.github/workflows/release-cycle.yml`). If a picked commit adds a changeset, its `changesets` job opens or updates the `Release vX.Y.Z` PR, and merging that PR publishes the next RC. If no picked commit adds a changeset, nothing is published: the commits ship with the next RC or the final release.
- The push also runs the full `checks` workflow on `$REL`, which covers the tests step 5 skipped.

Then ask in a paragraph of its own:

> Push these N commits to <UP>/<REL>?

Only push on an explicit yes:

```bash
git -C "${WT:?}" push "${UP:?}" "HEAD:${REL:?}"
```

It must be a fast-forward. Never force-push a release branch. If the push is refused because the remote can't be pushed to (step 1), stop and ask which remote or URL to push to.

## 7. Clean up

```bash
git worktree remove --force "${WT:?}"
```

Report the pushed range (`old..new`), the commits it contains, the test result, and links to the workflow runs it started:

```bash
gh run list --repo OpenZeppelin/openzeppelin-contracts --branch "${REL:?}" --limit 5
```

The user's main checkout and current branch are left untouched.

## If the skill stops

Whenever the skill stops before step 7 (conflict, unsigned commit, failing tests, the user declines), give the worktree path `$WT` so the user can inspect it or carry on by hand, and say how to remove it:

```bash
git -C "${WT:?}" cherry-pick --abort   # only if a cherry-pick is in progress
git worktree remove --force "${WT:?}"
```

Don't remove it yourself unless the user asks: they may want to resolve the conflict there.
