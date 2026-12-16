---
name: backport-to-rc
description: Cherry-pick commits from master onto the latest release-vX.Y branch while it is in release-candidate mode, test them, and push after confirmation. Use only when the user runs /backport-to-rc.
disable-model-invocation: true
argument-hint: '[PR numbers or commit SHAs to pick, e.g. 6943 6950]'
---

# Backport master commits to the release candidate branch

Goal: bring the release branch up to date with the `master` commits that should ship in the final release, without touching the user's main checkout.

Arguments (optional): `$ARGUMENTS`: PR numbers (`6943`, `#6943`) or commit SHAs to pick. If none are given, propose candidates (step 3) and ask.

## 1. Locate the release branch

```bash
git fetch origin --prune
REL=$(git branch -r --list 'origin/release-v*' | sed 's#^ *origin/##' | sort -V | tail -1)
git show "origin/$REL:.changeset/pre.json"   # must exist with "mode": "pre"
git show "origin/$REL:package.json" | grep '"version"'
```

If `pre.json` is missing or its mode isn't `pre`, the release is final. Stop and tell the user: backports to a released branch are a patch-release decision, not this workflow.

## 2. Work in a separate worktree

The user often keeps private files staged in the main checkout, and may have tests running there. Never switch branches in the main checkout. Use a throwaway worktree:

```bash
WT=$(mktemp -d)/release
git worktree add -q --detach "$WT" "origin/$REL"
ln -s "$(git rev-parse --show-toplevel)/node_modules" "$WT/node_modules"
```

The worktree is detached, so it works even if `$REL` is checked out elsewhere, and it never moves the local `$REL` branch. Step 6 pushes `HEAD` straight to `origin/$REL`.

## 3. List candidates

```bash
git cherry -v "origin/$REL" origin/master
```

Lines starting with `-` are already on the release branch as patch-equivalent cherry-picks. Lines starting with `+` are not.

`git cherry` compares patch-ids. A patch-id ignores whitespace, and it changes when a cherry-pick needed conflict edits. So also compare the release branch's PR numbers:

```bash
git log --format=%s "$(git merge-base "origin/$REL" origin/master)..origin/$REL" | grep -o '(#[0-9]*)$'
```

Flag a `+` commit whose PR number appears there: it was probably picked with edits. Also flag a `-` commit whose PR number doesn't appear there: it matched some other change.

For each `-` commit whose PR number does appear, check that its release counterpart is identical, including whitespace. Compare verbatim patch-ids, which don't ignore whitespace (git ≥ 2.39):

```bash
git show <master-sha> | git patch-id --verbatim
git show <release-sha> | git patch-id --verbatim   # first field must match
```

Flag the commit if they differ. Whitespace can change behavior, for example inside a string literal.

For each flagged commit, show `git range-diff` or the diff of the two commits and ask the user. Otherwise ignore `-` commits. For each `+` commit, list its files (`git show --stat --format= <sha>`) and sort it into a category:

- **contracts**: touches `contracts/` outside `contracts/mocks/`. This includes NatSpec-only edits, because NatSpec ships as API docs.
- **docs**: touches `docs/` or `contracts/**/README.adoc`.
- **other**: only tests, mocks, CI (`.github/`), scripts, or lint config.

Show a table (SHA, PR, title, category, already-picked?). Recommend picking every **contracts** and **docs** commit. **other** commits are optional. Mention them, but don't pick them unless the user asks. If `$ARGUMENTS` named the commits, check them against the table and flag any that are already picked or not on master.

Get explicit confirmation of the final list before cherry-picking.

## 4. Cherry-pick (oldest first)

```bash
git -C "$WT" cherry-pick <sha1> <sha2> ...
```

- No `-x`. Earlier backports on release branches don't use it.
- Signing comes from the user's git config (`commit.gpgsign`). Afterwards, check that every new commit has `%G?` = `G`: `git -C "$WT" log --format='%h %G? %s' "origin/$REL..HEAD"`. If any commit isn't `G`, stop, show it, and ask. Don't run tests or push. If any commit isn't `G`, stop, show it, and ask. Don't run tests or push.
- Conflicts:
  - If the only conflict is the `// OpenZeppelin Contracts (last updated vX.Y.Z) (...)` header line, keep the release branch's version (`HEAD` side). Release tooling rewrites it anyway.
  - For any other conflict, stop, show the conflict, and ask. Don't resolve it on your own judgement.
- If a picked commit adds a `.changeset/*.md`, say so: in pre mode it is published in the next RC / final changelog.

## 5. Test only what was touched

Run only the test files the picked commits touched (never the full `npm test`), inside the worktree:

```bash
cd "$WT"
npx hardhat test <touched *.test.js and *.t.sol files>   # if any
npm run test:generation                                  # if scripts/generate/ was touched
```

`npx hardhat test` runs both `.test.js` (mocha) and `.t.sol` (Solidity) files. Never run it without file arguments: that runs the full suite.

If a picked contract change came without a touched test file, find the matching `test/<same path>/<Name>.test.js` and/or `<Name>.t.sol` (whichever exist) and add them to the command.

Hardhat compiles every contract, so this takes a few minutes. Run it in the background and wait for it to finish before going on.

If tests fail, report the output and stop. Don't push.

## 6. Confirm and push

Show the commits that will go out (`git -C "$WT" log --oneline "origin/$REL..HEAD"`), their signature status, and the test result. Then ask in a paragraph of its own:

> Push these N commits to origin/<REL>?

Only push on an explicit yes:

```bash
git -C "$WT" push origin "HEAD:$REL"
```

It must be a fast-forward. Never force-push a release branch.

## 7. Clean up

```bash
git worktree remove --force "$WT"
```

Report the pushed range (`old..new`), the commits it contains, and the test result. The user's main checkout and current branch are left untouched.
