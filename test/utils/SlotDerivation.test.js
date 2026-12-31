import { network } from 'hardhat';
import { expect } from 'chai';
import { erc7201Slot } from '../helpers/storage';
import * as random from '../helpers/random';

const {
  ethers,
  networkHelpers: { loadFixture },
} = await network.create();

async function fixture() {
  const [account] = await ethers.getSigners();
  const mock = await ethers.deployContract('$SlotDerivation');
  return { mock, account };
}

describe('SlotDerivation', function () {
  beforeEach(async function () {
    Object.assign(this, await loadFixture(fixture));
  });

  describe('namespaces', function () {
    const namespace = 'example.main';

    it('erc-7201', async function () {
      expect(await this.mock.$erc7201Slot(namespace)).to.equal(erc7201Slot(namespace));
    });
  });

  describe('derivation', function () {
    it('offset', async function () {
      const base = random.bytes32();
      const offset = random.uint256();
      expect(await this.mock.$offset(base, offset)).to.equal((ethers.toBigInt(base) + offset) & ethers.MaxUint256);
    });
  });
});
