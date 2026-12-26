import { network } from 'hardhat';
import { expect } from 'chai';
import { PANIC_CODES } from '@nomicfoundation/hardhat-ethers-chai-matchers/panic';
import { RevertType } from '../helpers/enums';

const {
  ethers,
  networkHelpers: { loadFixture },
} = await network.create();

async function fixture() {
  const [deployer, other] = await ethers.getSigners();

  const factory = await ethers.deployContract('$Create');

  // Bytecode for deploying a contract that includes a constructor.
  // We use a vesting wallet, with 3 constructor arguments.
  const constructorByteCode = await ethers
    .getContractFactory('VestingWallet')
    .then(factory => ethers.concat([factory.bytecode, factory.interface.encodeDeploy([other.address, 0n, 0n])]));

  // Bytecode for deploying a contract that has no constructor logic.
  // Here we use the Create helper factory.
  const constructorLessBytecode = await ethers
    .getContractFactory('$Create')
    .then(factory => ethers.concat([factory.bytecode, factory.interface.encodeDeploy([])]));

  const mockFactory = await ethers.getContractFactory('ConstructorMock');

  return { deployer, other, factory, constructorByteCode, constructorLessBytecode, mockFactory };
}

describe('Create', function () {
  const salt = 'salt message';
  const saltHex = ethers.id(salt);

  beforeEach(async function () {
    Object.assign(this, await loadFixture(fixture));
  });

  describe('getCreate2Address', function () {
    it('computes the correct contract address', async function () {
      const onChainComputed = await this.factory.$getCreate2Address(
        saltHex,
        ethers.keccak256(this.constructorByteCode),
      );
      const offChainComputed = ethers.getCreate2Address(
        this.factory.target,
        saltHex,
        ethers.keccak256(this.constructorByteCode),
      );
      expect(onChainComputed).to.equal(offChainComputed);
    });

    it('computes the correct contract address with deployer', async function () {
      const onChainComputed = await this.factory.$getCreate2Address(
        saltHex,
        ethers.keccak256(this.constructorByteCode),
        ethers.Typed.address(this.deployer),
      );
      const offChainComputed = ethers.getCreate2Address(
        this.deployer.address,
        saltHex,
        ethers.keccak256(this.constructorByteCode),
      );
      expect(onChainComputed).to.equal(offChainComputed);
    });
  });

  describe('create', function () {
    beforeEach(function () {
      this.deploy = (amount, bytecode) => this.factory.$create(amount, bytecode);
      this.predict = async () =>
        ethers.getCreateAddress({
          from: this.factory.target,
          nonce: await ethers.provider.getTransactionCount(this.factory),
        });
    });

    shouldBehaveLikeDeployment('return$create');

    it('deploys the same bytecode twice at different addresses', async function () {
      const first = await this.predict();
      await expect(this.deploy(0n, this.constructorByteCode)).to.emit(this.factory, 'return$create').withArgs(first);
      const second = await this.predict();
      expect(second).to.not.equal(first);
      await expect(this.deploy(0n, this.constructorByteCode)).to.emit(this.factory, 'return$create').withArgs(second);
    });
  });

  describe('create2', function () {
    beforeEach(function () {
      this.deploy = (amount, bytecode) => this.factory.$create2(amount, saltHex, bytecode);
      this.predict = bytecode => ethers.getCreate2Address(this.factory.target, saltHex, ethers.keccak256(bytecode));
    });

    shouldBehaveLikeDeployment('return$create2');

    it('reverts when deploying the same bytecode with the same salt twice', async function () {
      await this.deploy(0n, this.constructorByteCode);
      await expect(this.deploy(0n, this.constructorByteCode)).to.be.revertedWithCustomError(
        this.factory,
        'FailedDeployment',
      );
    });
  });
});

function shouldBehaveLikeDeployment(event) {
  it('deploys a contract without constructor arguments', async function () {
    const predicted = await this.predict(this.constructorLessBytecode);
    await expect(this.deploy(0n, this.constructorLessBytecode)).to.emit(this.factory, event).withArgs(predicted);
    expect(await ethers.provider.getCode(predicted)).to.equal(await ethers.provider.getCode(this.factory));
  });

  it('deploys a contract with constructor arguments', async function () {
    const predicted = await this.predict(this.constructorByteCode);
    await expect(this.deploy(0n, this.constructorByteCode)).to.emit(this.factory, event).withArgs(predicted);
    const instance = await ethers.getContractAt('VestingWallet', predicted);
    expect(await instance.owner()).to.equal(this.other);
  });

  it('deploys a contract with funds deposited in the factory', async function () {
    const value = 10n;
    await this.deployer.sendTransaction({ to: this.factory, value });
    const predicted = await this.predict(this.constructorByteCode);
    expect(await ethers.provider.getBalance(this.factory)).to.equal(value);
    expect(await ethers.provider.getBalance(predicted)).to.equal(0n);
    await expect(this.deploy(value, this.constructorByteCode)).to.emit(this.factory, event).withArgs(predicted);
    expect(await ethers.provider.getBalance(this.factory)).to.equal(0n);
    expect(await ethers.provider.getBalance(predicted)).to.equal(value);
  });

  it('rejects empty bytecode', async function () {
    await expect(this.deploy(0n, '0x')).to.be.revertedWithCustomError(this.factory, 'CreateEmptyBytecode');
  });

  it('rejects an insufficient factory balance', async function () {
    await expect(this.deploy(1n, this.constructorByteCode))
      .to.be.revertedWithCustomError(this.factory, 'InsufficientBalance')
      .withArgs(0n, 1n);
  });

  describe('constructor reverts', function () {
    beforeEach(function () {
      this.deployReverting = type =>
        this.deploy(0n, ethers.concat([this.mockFactory.bytecode, this.mockFactory.interface.encodeDeploy([type])]));
    });

    it('reports a failed deployment for empty revert data', async function () {
      await expect(this.deployReverting(RevertType.RevertWithoutMessage)).to.be.revertedWithCustomError(
        this.factory,
        'FailedDeployment',
      );
    });

    it('bubbles up a message', async function () {
      await expect(this.deployReverting(RevertType.RevertWithMessage)).to.be.revertedWith('ConstructorMock: reverting');
    });

    it('bubbles up a custom error', async function () {
      await expect(this.deployReverting(RevertType.RevertWithCustomError)).to.be.revertedWithCustomError(
        { interface: this.mockFactory.interface },
        'CustomError',
      );
    });

    it('bubbles up a panic', async function () {
      await expect(this.deployReverting(RevertType.Panic)).to.be.revertedWithPanic(PANIC_CODES.DIVISION_BY_ZERO);
    });
  });
}
