import path from 'node:path';

import type { ConfigHooks } from 'hardhat/types/hooks';

export type * from '../type-extensions.ts';

export default async (): Promise<Partial<ConfigHooks>> => ({
  validateUserConfig: async userConfig => {
    const results: Array<{ path: string[]; message: string }> = [];

    if (userConfig.exposed?.prefix !== undefined && typeof userConfig.exposed?.prefix !== 'string') {
      results.push({ path: ['exposed', 'prefix'], message: 'Expected an optional string.' });
    }
    if (
      userConfig.exposed?.exclude !== undefined &&
      (!Array.isArray(userConfig.exposed.exclude) || userConfig.exposed.exclude.some(e => typeof e !== 'string'))
    ) {
      results.push({ path: ['exposed', 'exclude'], message: 'Expected an optional string[].' });
    }
    if (
      userConfig.exposed?.include !== undefined &&
      (!Array.isArray(userConfig.exposed.include) || userConfig.exposed.include.some(e => typeof e !== 'string'))
    ) {
      results.push({ path: ['exposed', 'include'], message: 'Expected an optional string[].' });
    }
    if (userConfig.exposed?.outDir !== undefined && typeof userConfig.exposed?.outDir !== 'string') {
      results.push({ path: ['exposed', 'outDir'], message: 'Expected an optional string.' });
    }
    if (userConfig.exposed?.initializers !== undefined && typeof userConfig.exposed?.initializers !== 'boolean') {
      results.push({ path: ['exposed', 'initializers'], message: 'Expected an optional boolean.' });
    }
    if (userConfig.exposed?.imports !== undefined && typeof userConfig.exposed?.imports !== 'boolean') {
      results.push({ path: ['exposed', 'imports'], message: 'Expected an optional boolean.' });
    }
    return results;
  },

  resolveUserConfig: async (userConfig, resolveConfigurationVariable, next) => {
    const partiallyResolvedConfig = await next(userConfig, resolveConfigurationVariable);

    // Patterns starting with `npm:` match the npm root paths of the files listed in `solidity.npmFilesToBuild` (e.g.
    // `npm:@openzeppelin/contracts/**/*.sol`), and are kept as-is.
    const makeAbsolutePath = (p: string) =>
      path.isAbsolute(p) || p.startsWith('npm:') ? p : path.resolve(partiallyResolvedConfig.paths.root, p);

    // Note: the output directory is deliberately NOT added to `paths.sources.solidity` here. The `build` task adds it,
    // in place, right after generating its content. That way tasks that don't generate the exposed contracts (docgen,
    // transpile, `build --no-expose`, ...) neither compile them nor see them as one of the project source directories.
    return {
      ...partiallyResolvedConfig,
      exposed: {
        prefix: userConfig.exposed?.prefix ?? '$',
        exclude: (userConfig.exposed?.exclude ?? []).map(makeAbsolutePath),
        include: (userConfig.exposed?.include ?? ['**/*']).map(makeAbsolutePath),
        outDir: makeAbsolutePath(userConfig.exposed?.outDir ?? 'contracts-exposed'),
        initializers: userConfig.exposed?.initializers ?? false,
        imports: userConfig.exposed?.imports ?? false,
      },
    };
  },
});
