import { network } from 'hardhat';
import { expect } from 'chai';
import * as random from '../helpers/random';
import { capitalize } from '../helpers/strings';
import { ARRAYS_TYPES as TYPES } from '../../scripts/generate/data.js';

const {
  ethers,
  networkHelpers: { loadFixture },
} = await network.create();

// See https://en.cppreference.com/w/cpp/algorithm/lower_bound
const lowerBound = (array, value) => {
  const i = array.findIndex(element => value <= element);
  return i === -1 ? array.length : i;
};

// See https://en.cppreference.com/w/cpp/algorithm/upper_bound
const upperBound = (array, value) => {
  const i = array.findIndex(element => value < element);
  return i === -1 ? array.length : i;
};

const hasDuplicates = array => array.some((v, i) => array.indexOf(v) != i);

// Chai matchers expect hexadecimal data when dealing with bytes
const randomOf = type => random[type === 'bytes' ? 'hexBytes' : type];

async function fixture() {
  return { mock: await ethers.deployContract('$Arrays') };
}

describe('Arrays', function () {
  beforeEach(async function () {
    Object.assign(this, await loadFixture(fixture));
  });

  describe('search', function () {
    for (const [title, { array, tests }] of Object.entries({
      'Even number of elements': {
        array: [11n, 12n, 13n, 14n, 15n, 16n, 17n, 18n, 19n, 20n],
        tests: {
          'basic case': 16n,
          'first element': 11n,
          'last element': 20n,
          'searched value is over the upper boundary': 32n,
          'searched value is under the lower boundary': 2n,
        },
      },
      'Odd number of elements': {
        array: [11n, 12n, 13n, 14n, 15n, 16n, 17n, 18n, 19n, 20n, 21n],
        tests: {
          'basic case': 16n,
          'first element': 11n,
          'last element': 21n,
          'searched value is over the upper boundary': 32n,
          'searched value is under the lower boundary': 2n,
        },
      },
      'Array with gap': {
        array: [11n, 12n, 13n, 14n, 15n, 20n, 21n, 22n, 23n, 24n],
        tests: {
          'search value in gap': 17n,
        },
      },
      'Array with duplicated elements': {
        array: [0n, 10n, 10n, 10n, 10n, 10n, 10n, 10n, 20n],
        tests: {
          'search value is duplicated': 10n,
        },
      },
      'Array with duplicated first element': {
        array: [10n, 10n, 10n, 10n, 10n, 10n, 10n, 20n],
        tests: {
          'search value is duplicated first element': 10n,
        },
      },
      'Array with duplicated last element': {
        array: [0n, 10n, 10n, 10n, 10n, 10n, 10n, 10n],
        tests: {
          'search value is duplicated last element': 10n,
        },
      },
      'Empty array': {
        array: [],
        tests: {
          'always returns 0 for empty array': 10n,
        },
      },
    })) {
      describe(title, function () {
        const fixture = async () => {
          return { instance: await ethers.deployContract('Uint256ArraysMock', [array]) };
        };

        beforeEach(async function () {
          Object.assign(this, await loadFixture(fixture));
        });

        for (const [name, input] of Object.entries(tests)) {
          describe(name, function () {
            it('[deprecated] findUpperBound', async function () {
              // findUpperBound does not support duplicated
              if (hasDuplicates(array)) {
                await expect(this.instance.findUpperBound(input)).to.eventually.equal(upperBound(array, input) - 1);
              } else {
                await expect(this.instance.findUpperBound(input)).to.eventually.equal(lowerBound(array, input));
              }
            });

            it('lowerBound', async function () {
              await expect(this.instance.lowerBound(input)).to.eventually.equal(lowerBound(array, input));
              await expect(this.instance.lowerBoundMemory(array, input)).to.eventually.equal(lowerBound(array, input));
            });

            it('upperBound', async function () {
              await expect(this.instance.upperBound(input)).to.eventually.equal(upperBound(array, input));
              await expect(this.instance.upperBoundMemory(array, input)).to.eventually.equal(upperBound(array, input));
            });
          });
        }
      });
    }
  });

  for (const { type: name, size } of TYPES) {
    const elements = Array.from({ length: 10 }, randomOf(name));

    describe(name, function () {
      const fixture = async () => {
        return { instance: await ethers.deployContract(`${capitalize(name)}ArraysMock`, [elements]) };
      };

      beforeEach(async function () {
        Object.assign(this, await loadFixture(fixture));
      });

      describe('unsafeAccess', function () {
        describe('storage', function () {
          for (const i in elements) {
            it(`unsafeAccess within bounds #${i}`, async function () {
              await expect(this.instance.unsafeAccess(i)).to.eventually.equal(elements[i]);
            });
          }

          it('unsafeAccess outside bounds', async function () {
            await expect(this.instance.unsafeAccess(elements.length)).to.not.be.rejected;
          });

          it('unsafeSetLength changes the length or the array', async function () {
            const newLength = random.uint256();

            await expect(this.instance.length()).to.eventually.equal(elements.length);
            await expect(this.instance.unsafeSetLength(newLength)).to.not.be.rejected;
            await expect(this.instance.length()).to.eventually.equal(newLength);
          });
        });

        describe('memory', function () {
          const fragment = `$unsafeMemoryAccess(${name}[] arr, uint256 pos)`;

          for (const i in elements) {
            it(`unsafeMemoryAccess within bounds #${i}`, async function () {
              await expect(this.mock[fragment](elements, i)).to.eventually.equal(elements[i]);
            });
          }

          it('unsafeMemoryAccess outside bounds', async function () {
            await expect(this.mock[fragment](elements, elements.length)).to.not.be.rejected;
          });

          it('unsafeMemoryAccess loop around', async function () {
            for (let i = 251n; i < 256n; ++i) {
              await expect(this.mock[fragment](elements, 2n ** i - 1n)).to.eventually.equal(
                size ? BigInt(elements.length) : randomOf(name).zero,
              );
              await expect(this.mock[fragment](elements, 2n ** i + 0n)).to.eventually.equal(elements[0]);
              await expect(this.mock[fragment](elements, 2n ** i + 1n)).to.eventually.equal(elements[1]);
            }
          });
        });
      });
    });
  }
});
