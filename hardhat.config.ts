import { defineConfig } from 'hardhat/config';

// Plugins
import hardhatEthers from '@nomicfoundation/hardhat-ethers';
import hardhatEthersChaiMatchers from '@nomicfoundation/hardhat-ethers-chai-matchers';
import hardhatIgnoreWarnings from 'hardhat-ignore-warnings';
import hardhatMocha from '@nomicfoundation/hardhat-mocha';
import hardhatNetworkHelpers from '@nomicfoundation/hardhat-network-helpers';
import hardhatPredeploy from 'hardhat-predeploy';
import hardhatDocgen from './hardhat/hardhat-solidity-docgen/plugin.ts';
import hardhatExposed from './hardhat/hardhat-exposed/plugin.ts';
import hardhatTranspiler from './hardhat/hardhat-transpiler/plugin.ts';
import hardhatOzContractsHelpers from './hardhat/hardhat-oz-contracts-helpers/plugin.ts';
import hardhatYul from './hardhat/hardhat-yul/plugin.ts';
import './hardhat/async-test-sanity.ts';

// Parameters
import yargs from 'yargs/yargs';
const argv = await yargs()
  .env('')
  .options({
    compilerType: { type: 'string', choices: ['solc', 'slang'], default: 'solc' },
    compilerVersion: { type: 'string', default: '0.8.35' },
    src: { type: 'string', default: 'contracts' },
    runs: { type: 'number', default: 200 },
    ir: { type: 'boolean', default: false },
    evm: { type: 'string', default: 'osaka' },
    hardfork: { type: 'string', default: 'amsterdam' },
  })
  .parse();
const coverage = process.argv.includes('--coverage') || process.env.HARDHAT_COVERAGE === 'true';

// Compilers
const solc = {
  version: argv.compilerVersion,
  settings: {
    optimizer: {
      enabled: true,
      runs: argv.runs,
    },
    evmVersion: argv.evm,
    viaIR: argv.ir,
    outputSelection: { '*': { '*': ['storageLayout'] } },
  },
};
// slang always optimizes through LLVM: `runs` and `viaIR` do not apply to it.
const slang = {
  type: 'slang' as const,
  version: argv.compilerVersion,
  settings: {
    evmVersion: argv.evm,
    outputSelection: { '*': { '*': ['storageLayout'] } },
  },
};
// The plugins and config each compiler type needs. Plugins are only imported for the selected compiler: hardhat-slang
// requires a `slang` build profile as soon as it is loaded, and Hardhat warns about imported plugins that are unused.
const compiler = {
  solc: {
    plugins: async () => [],
    config: { solidity: solc },
  },
  slang: {
    plugins: () => import('@nomicfoundation/hardhat-slang').then(m => [m.default]),
    config: {
      // hardhat-slang requires a `slang` build profile, and only allows slang in the other profiles (here `default`,
      // from which `production` is derived) with `dangerouslyAllowSlangInProduction`.
      solidity: { profiles: { default: slang, slang } },
      slang: { dangerouslyAllowSlangInProduction: true },
    },
  },
}[argv.compilerType];

// Configuration
export default defineConfig({
  plugins: [
    // Imported plugins
    hardhatEthers,
    hardhatEthersChaiMatchers,
    hardhatIgnoreWarnings,
    hardhatMocha,
    hardhatNetworkHelpers,
    hardhatPredeploy,
    ...(await compiler.plugins()),
    // Local plugins
    hardhatDocgen,
    hardhatExposed,
    hardhatTranspiler,
    hardhatOzContractsHelpers,
    hardhatYul,
  ],
  paths: {
    sources: argv.src,
  },
  ...compiler.config,
  networks: {
    default: {
      type: 'edr-simulated',
      hardfork: argv.hardfork,
      // Exposed contracts often exceed the maximum contract size. For normal contract,
      // we rely on the `code-size` compiler warning, that will cause a compilation error.
      allowUnlimitedContractSize: true,
      // Since Amsterdam, code deposit is priced per byte. Coverage instrumentation makes some (exposed) mocks
      // so large that deploying them needs more gas than the default block gas limit.
      blockGasLimit: coverage ? 1_000_000_000n : undefined,
    },
  },
  test: {
    solidity: {
      fuzz: {
        runs: 5000,
        maxTestRejects: 150000,
      },
      fsPermissions: {
        readDirectory: ['node_modules/hardhat-predeploy/bin'],
      },
    },
  },
  coverage: {
    skipFiles: ['contracts/mocks/**', 'contracts-exposed/**', 'lib/**'],
  },
  warnings: {
    'lib/**/*': 'off',
    'npm/**/*': 'off',
    'test/**/*': 'off',
    'contracts-exposed/**/*': {
      'code-size': 'off',
      'initcode-size': 'off',
    },
    '*': {
      'transient-storage': 'off',
      6335: 'warn', // is-future-solidity-keyword
      default: 'error',
    },
  },
  exposed: {
    initializers: true,
    include: ['contracts/**/*.sol'],
    exclude: ['**/*WithInit.sol'],
  },
  docgen: await import('./docs/config.mjs').then(m => m.default),
});
