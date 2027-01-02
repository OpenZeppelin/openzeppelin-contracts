import fs from 'node:fs';
import path from 'node:path';

// Keeps track of which root files produced which exposed files, so that exposed files whose root was removed, renamed
// or excluded (e.g. after switching branches) can be deleted instead of lingering in the output directory, where
// they would still be compiled. Paths are stored relative to the project root.
export class ExposedManifest {
  private constructor(
    private readonly rootDir: string,
    private readonly manifestPath: string,
    // exposed file -> root files that produced it
    private readonly owners: Map<string, Set<string>>,
    // root file -> individual compilation job used to generate its wrappers
    private readonly buildIds = new Map<string, string>(),
  ) {}

  // Returns undefined if the manifest is missing or unreadable, in which case the output directory content is unknown.
  static load(rootDir: string, outDir: string): ExposedManifest | undefined {
    const manifestPath = path.join(outDir, 'manifest.json');
    try {
      const data: unknown = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (typeof data !== 'object' || data === null || Array.isArray(data)) return undefined;
      const { buildIds = {}, ...files } = data as Record<string, unknown>;
      if (typeof buildIds !== 'object' || buildIds === null || Array.isArray(buildIds)) return undefined;
      if (!Object.values(buildIds).every(id => typeof id === 'string')) return undefined;
      const owners = new Map<string, Set<string>>();
      for (const [file, roots] of Object.entries(files)) {
        if (!Array.isArray(roots) || !roots.every(root => typeof root === 'string')) return undefined;
        owners.set(file, new Set(roots));
      }
      return new ExposedManifest(rootDir, manifestPath, owners, new Map(Object.entries(buildIds)));
    } catch {
      return undefined;
    }
  }

  static empty(rootDir: string, outDir: string): ExposedManifest {
    return new ExposedManifest(rootDir, path.join(outDir, 'manifest.json'), new Map());
  }

  // Whether an exposed file was deleted from the output directory, in which case it must be regenerated.
  hasMissingFiles(): boolean {
    return Array.from(this.owners.keys()).some(file => !fs.existsSync(this.absolute(file)));
  }

  getBuildId(root: string): string | undefined {
    return this.buildIds.get(this.relative(root));
  }

  // Replaces the exposed files attributed to `roots` (which were just regenerated) by `files`, a map from each
  // generated file to the roots that produced it.
  setGenerated(roots: Map<string, string>, files: Map<string, string[]>): void {
    const relRoots = Array.from(roots.keys(), r => this.relative(r));
    for (const [root, id] of roots) this.buildIds.set(this.relative(root), id);
    for (const owners of this.owners.values()) {
      relRoots.forEach(r => owners.delete(r));
    }
    for (const [file, fileOwners] of files) {
      const owners = this.owners.get(this.relative(file)) ?? new Set();
      fileOwners.forEach(r => owners.add(this.relative(r)));
      this.owners.set(this.relative(file), owners);
    }
  }

  // Deletes the exposed files that are not produced by any of the `roots` anymore, then saves the manifest.
  prune(roots: Iterable<string>): void {
    const relRoots = new Set(Array.from(roots, r => this.relative(r)));
    for (const [file, owners] of this.owners) {
      owners.forEach(owner => relRoots.has(owner) || owners.delete(owner));
      if (owners.size === 0) {
        this.owners.delete(file);
        this.remove(this.absolute(file));
      }
    }

    fs.mkdirSync(path.dirname(this.manifestPath), { recursive: true });
    const owners = Object.fromEntries(Array.from(this.owners, ([f, o]) => [f, Array.from(o).sort()]));
    const buildIds = Object.fromEntries(Array.from(relRoots, root => [root, this.buildIds.get(root)]));
    fs.writeFileSync(this.manifestPath, JSON.stringify({ ...owners, buildIds }, null, 2));
  }

  // Removes a file, and the directories that it leaves empty, up to the output directory. Files outside of the output
  // directory are never removed, whatever the manifest says.
  private remove(file: string): void {
    const outDir = path.dirname(this.manifestPath);
    if (!file.startsWith(outDir + path.sep)) return;

    fs.rmSync(file, { force: true });
    for (let dir = path.dirname(file); dir.startsWith(outDir + path.sep); dir = path.dirname(dir)) {
      if (!fs.existsSync(dir) || fs.readdirSync(dir).length > 0) break;
      fs.rmdirSync(dir);
    }
  }

  // npm roots (`npm:<module>`, see `npmFilesToBuild`) are not paths: they are stored as-is.
  private relative(p: string): string {
    return p.startsWith('npm:') ? p : path.relative(this.rootDir, p);
  }

  private absolute(p: string): string {
    return path.resolve(this.rootDir, p);
  }
}
