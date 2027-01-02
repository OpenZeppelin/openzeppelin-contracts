import fs from 'fs';
import { findAll, astDereferencer, srcDecoder } from 'solidity-ast/utils.js';
import { extractStorageLayout } from '@openzeppelin/upgrades-core/dist/storage/extract.js';

import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';

const { _: artifacts } = yargs(hideBin(process.argv)).argv;
const inputArtifacts = artifacts.filter(p => !p.endsWith('.output.json'));

// Only the library's own contracts: not tests, dependencies under `lib/`, mocks or exposed wrappers.
const includePath = ['contracts/'];
const skipPath = ['contracts/mocks/'];
// Files that only exist to be checked, such as storage structs defined by libraries. Kept even under `skipPath`.
const keepSuffixes = ['.storage.sol', '.storageUpgradeable.sol'];
const skipKind = ['interface', 'library'];

function extractLayouts(path) {
  const layout = {};
  const { input } = JSON.parse(fs.readFileSync(path));
  const outputPath = path.replace(/\.json$/, '.output.json');
  const { output } = JSON.parse(fs.readFileSync(outputPath));

  const decoder = srcDecoder(input, output);
  const deref = astDereferencer(output);

  for (const src in output.contracts) {
    const source = src.replace(/^project\//, '');
    const included =
      includePath.some(prefix => source.startsWith(prefix)) &&
      (keepSuffixes.some(suffix => source.endsWith(suffix)) || !skipPath.some(prefix => source.startsWith(prefix)));
    if (!included) {
      continue;
    }

    for (const contractDef of findAll('ContractDefinition', output.sources[src].ast)) {
      if (skipKind.includes(contractDef.contractKind)) {
        continue;
      }

      layout[contractDef.name] = extractStorageLayout(
        contractDef,
        decoder,
        deref,
        output.contracts[src][contractDef.name].storageLayout,
      );
    }
  }
  return layout;
}

console.log(JSON.stringify(Object.assign({}, ...inputArtifacts.map(extractLayouts))));
