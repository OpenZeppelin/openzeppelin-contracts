import type { CompilationJob, SolidityBuildInfo } from 'hardhat/types/solidity';

export async function compilationJobToAstOnlyBuildInfo(compilationJob: CompilationJob): Promise<SolidityBuildInfo> {
  const originalBuildId = await compilationJob.getBuildId();
  const originalSolcInput = await compilationJob.getSolcInput();

  return {
    _format: 'hh3-sol-build-info-1',
    id: originalBuildId + '-ast-only',
    solcVersion: compilationJob.solcConfig.version,
    solcLongVersion: compilationJob.solcLongVersion,
    input: {
      ...originalSolcInput,
      // This build info is always compiled with solc, whatever the compiler of the compilation job (e.g. slang). Only
      // keep the settings that matter for the AST: other compilers add keys of their own, that solc rejects.
      settings: {
        remappings: originalSolcInput.settings.remappings,
        evmVersion: originalSolcInput.settings.evmVersion,
        optimizer: { enabled: false },
        outputSelection: {
          '*': {
            '': ['ast'],
          },
        },
      },
    },
    userSourceNameMap: compilationJob.dependencyGraph.getRootsUserSourceNameMap(),
  };
}
