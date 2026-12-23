import { network } from 'hardhat';
import { expect } from 'chai';

const {
  ethers,
  helpers: { chain },
  networkHelpers: { loadFixture },
} = await network.create();

const EVM = '0x0000';
const SOLANA = '0x0002';
const UNKNOWN = '0x1234';

const chainReference = '0x01';
const zeros = length => ethers.toBeHex(0, length);
const nonZeros = length => ethers.toBeHex(1, length);

async function fixture() {
  // CrosschainLinked is abstract (missing `_processMessage`), so it is tested through BridgeERC20.
  const token = await ethers.deployContract('$ERC20', ['Token', 'T']);
  const linked = await ethers.deployContract('$BridgeERC20', [[], token]);
  const interoperableAddress = await ethers.deployContract('$InteroperableAddress');
  return { linked, interoperableAddress };
}

describe('CrosschainLinked', function () {
  beforeEach(async function () {
    Object.assign(this, await loadFixture(fixture));
  });

  describe('_isValidReceiver', function () {
    for (const { description, chainType, addr, expected } of [
      { description: 'EVM address', chainType: EVM, addr: nonZeros(20), expected: true },
      { description: 'EVM zero address', chainType: EVM, addr: zeros(20), expected: false },
      { description: 'EVM empty address', chainType: EVM, addr: '0x', expected: false },
      { description: 'EVM address that is too short', chainType: EVM, addr: nonZeros(19), expected: false },
      { description: 'EVM address that is too long', chainType: EVM, addr: nonZeros(32), expected: false },
      { description: 'Solana address', chainType: SOLANA, addr: nonZeros(32), expected: true },
      { description: 'Solana zero address', chainType: SOLANA, addr: zeros(32), expected: true },
      { description: 'Solana address with invalid length', chainType: SOLANA, addr: nonZeros(20), expected: false },
      { description: 'unknown chain type address', chainType: UNKNOWN, addr: nonZeros(20), expected: true },
      { description: 'unknown chain type zero address', chainType: UNKNOWN, addr: zeros(20), expected: true },
      { description: 'unknown chain type empty address', chainType: UNKNOWN, addr: '0x', expected: false },
    ]) {
      it(`${expected ? 'accepts' : 'rejects'} ${description}`, async function () {
        await expect(
          this.linked.getFunction('$_isValidReceiver(bytes2,bytes,bytes)')(chainType, chainReference, addr),
        ).to.eventually.equal(expected);

        const receiver = await this.interoperableAddress.$formatV1(chainType, chainReference, addr);
        await expect(this.linked.getFunction('$_isValidReceiver(bytes)')(receiver)).to.eventually.equal(expected);
      });
    }

    it('rejects interoperable addresses that cannot be parsed', async function () {
      const receiver = chain.toErc7930(this.linked);

      for (const malformed of [
        '0x', // empty
        ethers.dataSlice(receiver, 0, -1), // truncated
        ethers.concat(['0x0002', ethers.dataSlice(receiver, 2)]), // unsupported version
      ]) {
        await expect(this.linked.getFunction('$_isValidReceiver(bytes)')(malformed)).to.eventually.be.false;
      }
    });
  });
});
