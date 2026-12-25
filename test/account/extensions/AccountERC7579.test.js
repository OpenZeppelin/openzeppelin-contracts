import { network } from 'hardhat';
import { expect } from 'chai';
import { getDomain } from '../../helpers/eip712';
import { ERC4337Helper } from '../../helpers/erc4337';
import { PackedUserOperation } from '../../helpers/eip712-types';
import { shouldBehaveLikeAccountCore } from '../Account.behavior';
import { shouldBehaveLikeAccountERC7579 } from './AccountERC7579.behavior';
import { shouldBehaveLikeERC1271 } from '../../utils/cryptography/ERC1271.behavior';

const connection = await network.create();
const {
  ethers,
  networkHelpers: { loadFixture, setCode },
} = connection;

// Runtime code that returns the first `size` bytes of `word`, regardless of the calldata.
const returns = (word, size) => ethers.concat(['0x7f', word, '0x5f5260', ethers.toBeHex(size, 1), '0x5ff3']);

async function fixture() {
  // EOAs and environment
  const [other] = await ethers.getSigners();
  const target = await ethers.deployContract('CallReceiverMock');
  const anotherTarget = await ethers.deployContract('CallReceiverMock');

  // ERC-7579 validator
  const validator = await ethers.deployContract('$ERC7579ValidatorMock');

  // ERC-4337 signer
  const signer = ethers.Wallet.createRandom();

  // ERC-4337 account
  const helper = new ERC4337Helper(connection);
  const mock = await helper.newAccount('$AccountERC7579Mock', [
    validator,
    ethers.solidityPacked(['address'], [signer.address]),
  ]);

  // ERC-4337 Entrypoint domain
  const entrypointDomain = await getDomain(ethers.predeploy.entrypoint.v09);

  return { helper, validator, mock, entrypointDomain, signer, target, anotherTarget, other };
}

describe('AccountERC7579', function () {
  beforeEach(async function () {
    Object.assign(this, connection, await loadFixture(fixture));

    this.signer.signMessage = message =>
      ethers.Wallet.prototype.signMessage
        .bind(this.signer)(message)
        .then(sign => ethers.concat([this.validator.target, sign]));
    this.signer.signTypedData = (domain, types, values) =>
      ethers.Wallet.prototype.signTypedData
        .bind(this.signer)(domain, types, values)
        .then(sign => ethers.concat([this.validator.target, sign]));
    this.signUserOp = userOp =>
      ethers.Wallet.prototype.signTypedData
        .bind(this.signer)(this.entrypointDomain, { PackedUserOperation }, userOp.packed)
        .then(signature => Object.assign(userOp, { signature }));

    this.userOp = { nonce: ethers.zeroPadBytes(ethers.hexlify(this.validator.target), 32) };
  });

  shouldBehaveLikeAccountCore();
  shouldBehaveLikeAccountERC7579();
  shouldBehaveLikeERC1271();

  describe('isValidSignature validator response', function () {
    const MAGIC_VALUE = '0x1626ba7e';
    const INVALID = '0xffffffff';

    beforeEach(async function () {
      await this.mock.deploy();
    });

    for (const { title, code, expected } of [
      {
        title: 'forwards the magic value',
        code: returns(ethers.zeroPadBytes(MAGIC_VALUE, 32), 32),
        expected: MAGIC_VALUE,
      },
      {
        title: 'forwards any other value',
        code: returns(ethers.zeroPadBytes('0x12345678', 32), 32),
        expected: '0x12345678',
      },
      { title: 'rejects a revert', code: '0x5f5ffd', expected: INVALID },
      { title: 'rejects a validator without code', code: '0x', expected: INVALID },
      { title: 'rejects empty data', code: '0x00', expected: INVALID },
      {
        title: 'rejects data shorter than 32 bytes',
        code: returns(ethers.zeroPadBytes(MAGIC_VALUE, 32), 31),
        expected: INVALID,
      },
      {
        title: 'rejects a magic value with dirty lower bits',
        code: returns(ethers.concat([MAGIC_VALUE, ethers.toBeHex(1, 28)]), 32),
        expected: INVALID,
      },
    ]) {
      it(title, async function () {
        await setCode(this.validator.target, code);
        await expect(this.mock.isValidSignature(ethers.ZeroHash, this.validator.target)).to.eventually.equal(expected);
      });
    }
  });
});
