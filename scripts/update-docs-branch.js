import proc from 'child_process';
import fs from 'fs';

const read = cmd => proc.execSync(cmd, { encoding: 'utf8' }).trim();
const run = cmd => {
  proc.execSync(cmd, { stdio: 'inherit' });
};
const tryRead = cmd => {
  try {
    return read(cmd);
  } catch {
    return undefined;
  }
};

// Which branch(es) may publish docs. Defaults to release branches (`release-vX.Y[.Z]`), from which the
// version is taken. A downstream with a different process can override it via env, e.g. the community
// contracts publish from `master` (`DOCS_SOURCE_BRANCH_REGEX='^master$'`). When the branch name does not
// encode a version, it falls back to package.json below.
const sourceBranchRegex = new RegExp(
  process.env.DOCS_SOURCE_BRANCH_REGEX ??
    '^release-v(?<version>(?<major>\\d+)\\.(?<minor>\\d+)(?:\\.(?<patch>\\d+))?)$',
);

const currentBranch = read('git rev-parse --abbrev-ref HEAD');
const match = currentBranch.match(sourceBranchRegex);

if (!match) {
  console.error(`Not currently on a docs source branch (${sourceBranchRegex})`);
  process.exit(1);
}

const pkgVersion = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;

if (pkgVersion.includes('-') && !pkgVersion.includes('.0.0-')) {
  console.error('Refusing to update docs: non-major prerelease detected');
  process.exit(0);
}

// Prefer the version captured from the branch name; fall back to package.json when the branch does not
// encode one (e.g. `master`). This is a no-op for release branches, where the capture groups are always
// present, so it is safe to apply unconditionally.
const current = match.groups ?? {};
const major = current.major ?? pkgVersion.split('.')[0];
const minor = current.minor ?? pkgVersion.split('.')[1];
const docsBranch = `docs-v${major}.x`;

// Fetch remotes and find the docs branch if it exists
run('git fetch --all --no-tags');
const matchingDocsBranches = tryRead(`git rev-parse --glob='*/${docsBranch}'`);

if (!matchingDocsBranches) {
  // Create the branch
  run(`git checkout --orphan ${docsBranch}`);
} else {
  const [publishedRef, ...others] = new Set(matchingDocsBranches.split('\n'));
  if (others.length > 0) {
    console.error(
      `Found conflicting ${docsBranch} branches.\n` +
        'Either local branch is outdated or there are multiple matching remote branches.',
    );
    process.exit(1);
  }
  const publishedVersion = JSON.parse(read(`git show ${publishedRef}:package.json`)).version;
  const publishedMinor = publishedVersion.match(/\d+\.(?<minor>\d+)\.\d+/).groups.minor;
  if (minor < publishedMinor) {
    console.error('Refusing to update docs: newer version is published');
    process.exit(0);
  }

  run('git checkout --quiet --detach');
  run(`git reset --soft ${publishedRef}`);
  run(`git checkout ${docsBranch}`);
}

run('npm run prepare-docs');
run('git add -f docs'); // --force needed because generated docs files are gitignored
run('git commit -m "Update docs"');
run(`git checkout ${currentBranch}`);
