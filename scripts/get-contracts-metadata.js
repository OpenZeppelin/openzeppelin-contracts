import fs from 'fs';
import path from 'path';
import { glob } from 'glob';
import match from 'micromatch';
import { findAll } from 'solidity-ast/utils.js';

// `artifacts` paths, `pattern` and the `out/` glob resolve relative to the current working directory
// (not this script's location) so a downstream can reuse it; must be run from the project root.
export function getContractsMetadata(
  pattern = 'contracts/**/*.sol',
  skipPatterns = ['contracts/mocks/**/*.sol'],
  artifacts = [],
) {
  // Use available hardhat artifacts. They reliably identify pragmas and the contracts, libraries and interfaces
  // definitions with minimal IO operations.
  const metadata = Object.fromEntries(
    artifacts.flatMap(artifact => {
      const { output: solcOutput } = JSON.parse(fs.readFileSync(artifact));
      return Object.keys(solcOutput?.contracts ?? {})
        .filter(
          source =>
            match.all(source.replace(/^project\//, ''), pattern) &&
            !match.any(source.replace(/^project\//, ''), skipPatterns),
        )
        .map(source => [
          source.replace(/^project\//, ''),
          {
            pragma: Array.from(findAll('PragmaDirective', solcOutput.sources[source].ast))
              .find(({ literals }) => literals.at(0) == 'solidity')
              .literals.slice(1)
              .join('')
              // Separate the comparators of ranges (ex: '>0.8.999<0.10.0' → '>0.8.999 <0.10.0')
              .replace(/(?<=\d)(?=[<>=^~])/g, ' '),
            sources: Array.from(findAll('ImportDirective', solcOutput.sources[source].ast)).map(({ absolutePath }) =>
              absolutePath.replace(/^project\//, ''),
            ),
            interface: Array.from(findAll('ContractDefinition', solcOutput.sources[source].ast)).every(
              ({ contractKind }) => contractKind === 'interface',
            ),
          },
        ]);
    }),
  );

  // Artifacts are missing files that only include imports. We have a few of these in contracts/interfaces
  // We add the missing metadata entries using the foundry artifacts
  glob
    .sync(pattern)
    .filter(file => !match.any(file, skipPatterns) && !Object.hasOwn(metadata, file))
    .forEach(file => {
      const entries = glob.sync(`out/${path.basename(file)}/*`);
      metadata[file] = {
        pragma: fs.readFileSync(file, 'utf-8').match(/pragma solidity (?<pragma>[^;]+);/)?.groups.pragma,
        sources: entries
          .flatMap(entry => Object.keys(JSON.parse(fs.readFileSync(entry)).metadata.sources))
          .filter(source => source !== file && match.all(source, pattern) && !match.any(source, skipPatterns)),
        interface: entries.every(entry => path.basename(entry).match(/^I[A-Z]/)),
      };
    });

  return metadata;
}
