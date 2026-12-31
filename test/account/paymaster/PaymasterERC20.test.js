import { network, globalOptions } from 'hardhat';
import { expect } from 'chai';
import { anyValue } from '@nomicfoundation/hardhat-ethers-chai-matchers/withArgs';
import { getDomain } from '../../helpers/eip712';
import { formatType, PackedUserOperation } from '../../helpers/eip712-types';
import { ERC4337Helper, packValidationData } from '../../helpers/erc4337';
import { encodeBatch, encodeMode, CALL_TYPE_BATCH } from '../../helpers/erc7579';
import { shouldBehaveLikePaymaster } from './Paymaster.behavior';

const connection = await network.create();
const {
  ethers,
  networkHelpers: { loadFixture },
} = connection;

const value = ethers.parseEther('1');

async function fixture() {
  // EOAs and environment
  const [admin, receiver, other] = await ethers.getSigners();
  const target = await ethers.deployContract('CallReceiverMock');
  const token = await ethers.deployContract('$ERC20', ['Name', 'Symbol']);

  // signers
  const accountSigner = ethers.Wallet.createRandom();
  const oracleSigner = ethers.Wallet.createRandom();

  // ERC-4337 account
  const helper = new ERC4337Helper(connection);
  const account = await helper.newAccount('$AccountECDSAMock', [accountSigner, 'AccountECDSA', '1']);
  await account.deploy();

  // ERC-4337 paymaster
  const paymaster = await ethers.deployContract('$PaymasterERC20Mock', ['PaymasterERC20', '1']);
  await paymaster.$_grantRole(ethers.id('ORACLE_ROLE'), oracleSigner);
  await paymaster.$_grantRole(ethers.id('WITHDRAWER_ROLE'), admin);

  // Domains
  const entrypointDomain = await getDomain(ethers.predeploy.entrypoint.v09);
  const paymasterDomain = await getDomain(paymaster);

  const signUserOp = userOp =>
    accountSigner
      .signTypedData(entrypointDomain, { PackedUserOperation }, userOp.packed)
      .then(signature => Object.assign(userOp, { signature }));

  // [0x00:0x14                      ] token                 (IERC20)
  // [0x14:0x1a                      ] validAfter            (uint48)
  // [0x1a:0x20                      ] validUntil            (uint48)
  // [0x20:0x40                      ] tokenPerNative        (uint256)
  // [0x40:0x54                      ] oracle                (address)
  // [0x54:0x56                      ] oracleSignatureLength (uint16)
  // [0x56:0x56+oracleSignatureLength] oracleSignature       (bytes)
  const paymasterSignUserOp =
    oracle =>
    (userOp, { validAfter = 0n, validUntil = 0n, tokenPerNative = ethers.WeiPerEther, erc20 = token } = {}) => {
      userOp.paymasterData = ethers.solidityPacked(
        ['address', 'uint48', 'uint48', 'uint256', 'address'],
        [
          erc20.target ?? erc20.address ?? erc20,
          validAfter,
          validUntil,
          tokenPerNative,
          oracle.target ?? oracle.address ?? oracle,
        ],
      );
      return Promise.all([
        oracle.signTypedData(
          paymasterDomain,
          {
            TokenPrice: formatType({
              token: 'address',
              validAfter: 'uint48',
              validUntil: 'uint48',
              tokenPerNative: 'uint256',
            }),
          },
          {
            token: erc20.target ?? erc20.address ?? erc20,
            validAfter,
            validUntil,
            tokenPerNative,
          },
        ),
      ]).then(([oracleSignature]) => {
        userOp.paymasterData = ethers.concat([
          userOp.paymasterData,
          ethers.solidityPacked(['uint16', 'bytes'], [ethers.getBytes(oracleSignature).length, oracleSignature]),
        ]);
        return userOp;
      });
    };

  return {
    admin,
    receiver,
    other,
    target,
    token,
    account,
    paymaster,
    signUserOp,
    paymasterSignUserOp: paymasterSignUserOp(oracleSigner), // sign using the correct key
    paymasterSignUserOpInvalid: paymasterSignUserOp(other), // sign using the wrong key
  };
}

describe('PaymasterERC20', function () {
  beforeEach(async function () {
    Object.assign(this, connection, await loadFixture(fixture));
  });

  describe('core paymaster behavior', function () {
    beforeEach(async function () {
      await this.token.$_mint(this.account, value);
      await this.token.$_approve(this.account, this.paymaster, ethers.MaxUint256);
    });

    shouldBehaveLikePaymaster({ timeRange: true });
  });

  describe('pays with ERC-20 tokens', function () {
    beforeEach(async function () {
      await this.paymaster.deposit({ value });
      this.userOp ??= {};
      this.userOp.paymaster = this.paymaster;
    });

    it('succeeds paying with ERC-20 tokens', async function () {
      // fund account
      await this.token.$_mint(this.account, value);
      await this.token.$_approve(this.account, this.paymaster, ethers.MaxUint256);

      this.extraCalls = [];
      this.tokenMovements = [
        { account: this.account, factor: -1n },
        { account: this.paymaster, factor: 1n },
      ];

      const signedUserOp = await this.account
        // prepare user operation, with paymaster data
        .createUserOp({
          ...this.userOp,
          callData: this.account.interface.encodeFunctionData('execute', [
            encodeMode({ callType: CALL_TYPE_BATCH }),
            encodeBatch(...this.extraCalls, {
              target: this.target,
              data: this.target.interface.encodeFunctionData('mockFunctionExtra'),
            }),
          ]),
        })
        .then(op =>
          this.paymasterSignUserOp(op, {
            tokenPerNative: 2n * ethers.WeiPerEther,
          }),
        )
        .then(op => this.signUserOp(op));

      // send it to the entrypoint
      const txPromise = ethers.predeploy.entrypoint.v09.handleOps([signedUserOp.packed], this.receiver);

      // check main events (target call and sponsoring)
      await expect(txPromise)
        .to.emit(this.paymaster, 'UserOperationSponsored')
        .withArgs(signedUserOp.hash(), this.token, anyValue, 2n * ethers.WeiPerEther)
        .to.emit(this.target, 'MockFunctionCalledExtra')
        .withArgs(this.account, 0n);

      // parse logs:
      // - get tokenAmount repaid for the paymaster event
      // - get the actual gas cost from the entrypoint event
      const { logs } = await txPromise.then(tx => tx.wait());
      const { tokenAmount } = logs.map(ev => this.paymaster.interface.parseLog(ev)).find(Boolean).args;
      const { actualGasCost } = logs.find(ev => ev.fragment?.name == 'UserOperationEvent').args;
      // check token balances moved as expected
      await expect(txPromise).to.changeTokenBalances(
        ethers,
        this.token,
        this.tokenMovements.map(({ account }) => account),
        this.tokenMovements.map(({ factor = 0n, offset = 0n }) => offset + tokenAmount * factor),
      );
      // check that ether moved as expected
      await expect(txPromise).to.changeEtherBalances(
        ethers,
        [ethers.predeploy.entrypoint.v09, this.receiver],
        [-actualGasCost, actualGasCost],
      );

      // check token cost is within the expected values
      // skip gas consumption tests when running coverage (significantly affects the postOp costs)
      if (!globalOptions.coverage) {
        expect(tokenAmount)
          .to.be.greaterThan(actualGasCost * 2n)
          .to.be.lessThan((actualGasCost * 2n * 110n) / 100n); // covers costs with no more than 10% overcost
      }
    });

    it('prices the postOp unused-gas penalty so an inflated paymasterPostOpGasLimit cannot drain the paymaster', async function () {
      // fund account
      await this.token.$_mint(this.account, value);
      await this.token.$_approve(this.account, this.paymaster, ethers.MaxUint256);

      const signedUserOp = await this.account
        .createUserOp({
          ...this.userOp,
          // user inflates the postOp gas limit far beyond what postOp actually consumes
          paymasterPostOpGasLimit: 500_000n,
          callData: this.account.interface.encodeFunctionData('execute', [
            encodeMode({ callType: CALL_TYPE_BATCH }),
            encodeBatch({
              target: this.target,
              data: this.target.interface.encodeFunctionData('mockFunctionExtra'),
            }),
          ]),
        })
        .then(op => this.paymasterSignUserOp(op, { tokenPerNative: 2n * ethers.WeiPerEther }))
        .then(op => this.signUserOp(op));

      const logs = await ethers.predeploy.entrypoint.v09
        .handleOps([signedUserOp.packed], this.receiver)
        .then(tx => tx.wait())
        .then(({ logs }) => logs.map(ev => this.paymaster.interface.parseLog(ev) ?? ev));

      const { tokenAmount } = logs.find(ev => ev.fragment?.name == 'UserOperationSponsored').args;
      const { actualGasCost } = logs.find(ev => ev.fragment?.name == 'UserOperationEvent').args;

      // The EntryPoint debits the paymaster's deposit `actualGasCost`, which *includes* the unused-gas penalty on
      // the inflated postOp limit. The token charge (tokenPerNative = 2) must cover it, i.e. the user pays for the
      // penalty they induced rather than the paymaster subsidizing it out of its deposit.
      expect(tokenAmount).to.be.greaterThanOrEqual(2n * actualGasCost);
    });

    it('reverts with PaymasterERC20FailedRefund when token refund fails', async function () {
      const erc20Blocklist = await ethers.deployContract('$ERC20BlocklistMock', ['Token', 'TKN']);

      // fund account with the malicious token
      await erc20Blocklist.$_mint(this.account, value);
      await erc20Blocklist.$_approve(this.account, this.paymaster, ethers.MaxUint256);

      const extraCalls = [
        // Set the token to block all transfers during postOp
        {
          target: erc20Blocklist,
          data: erc20Blocklist.interface.encodeFunctionData('$_blockUser', [this.paymaster.target]),
        },
      ];

      const signedUserOp = await this.account
        .createUserOp({
          ...this.userOp,
          callData: this.account.interface.encodeFunctionData('execute', [
            encodeMode({ callType: CALL_TYPE_BATCH }),
            encodeBatch(...extraCalls, {
              target: this.target,
              data: this.target.interface.encodeFunctionData('mockFunctionExtra'),
            }),
          ]),
        })
        .then(op =>
          this.paymasterSignUserOp(op, {
            tokenPerNative: 2n * ethers.WeiPerEther,
            erc20: erc20Blocklist,
          }),
        )
        .then(op => this.signUserOp(op));

      const txPromise = ethers.predeploy.entrypoint.v09.handleOps([signedUserOp.packed], this.receiver);

      // Reverted post op does not revert the operation
      const { logs } = await txPromise.then(tx => tx.wait());
      const [, , , postOpRevertReason] = logs.find(v => v.fragment?.name === 'PostOpRevertReason').args;
      const postOpError = ethers.predeploy.entrypoint.v09.interface.parseError(postOpRevertReason);
      expect(postOpError.name).to.eq('PostOpReverted');
      const [paymasterRevertReason] = postOpError.args;
      const { name, args } = this.paymaster.interface.parseError(paymasterRevertReason);
      expect(name).to.eq('PaymasterERC20FailedRefund');
      const [token, prefundAmount] = args;
      expect(token).to.eq(erc20Blocklist.target);
      await expect(txPromise).to.changeTokenBalances(
        ethers,
        erc20Blocklist,
        [this.paymaster, signedUserOp.sender],
        [prefundAmount, -prefundAmount],
      );
    });

    it('reverts with an invalid token', async function () {
      // prepare user operation, with paymaster data
      const signedUserOp = await this.account
        .createUserOp(this.userOp)
        .then(op => this.paymasterSignUserOp(op, { erc20: this.other })) // not a token
        .then(op => this.signUserOp(op));

      // send it to the entrypoint
      await expect(ethers.predeploy.entrypoint.v09.handleOps([signedUserOp.packed], this.receiver))
        .to.be.revertedWithCustomError(ethers.predeploy.entrypoint.v09, 'FailedOp')
        .withArgs(0n, 'AA34 signature error');
    });

    it('reverts with insufficient balance', async function () {
      await this.token.$_mint(this.account, 1n); // not enough
      await this.token.$_approve(this.account, this.paymaster, ethers.MaxUint256);

      // prepare user operation, with paymaster data
      const signedUserOp = await this.account
        .createUserOp(this.userOp)
        .then(op => this.paymasterSignUserOp(op))
        .then(op => this.signUserOp(op));

      // send it to the entrypoint
      await expect(ethers.predeploy.entrypoint.v09.handleOps([signedUserOp.packed], this.receiver))
        .to.be.revertedWithCustomError(ethers.predeploy.entrypoint.v09, 'FailedOp')
        .withArgs(0n, 'AA34 signature error');
    });

    it('reverts with insufficient approval', async function () {
      await this.token.$_mint(this.account, value);
      await this.token.$_approve(this.account, this.paymaster, 1n);

      // prepare user operation, with paymaster data
      const signedUserOp = await this.account
        .createUserOp(this.userOp)
        .then(op => this.paymasterSignUserOp(op))
        .then(op => this.signUserOp(op));

      // send it to the entrypoint
      await expect(ethers.predeploy.entrypoint.v09.handleOps([signedUserOp.packed], this.receiver))
        .to.be.revertedWithCustomError(ethers.predeploy.entrypoint.v09, 'FailedOp')
        .withArgs(0n, 'AA34 signature error');
    });

    it('rejects tokenPerNative below _minTokensPerNative for the selected token', async function () {
      // A second token with a minimum of 2; the default token keeps the inherited default (0 = no minimum).
      const token2 = await ethers.deployContract('$ERC20', ['Name2', 'Symbol2']);
      await this.paymaster.setMinTokensPerNative(token2, 2n * ethers.WeiPerEther);

      // Fund both tokens identically so the only difference between the two ops is the minimum,
      // not the account's ability to pay (otherwise a failed prefund would also surface as AA34).
      for (const erc20 of [this.token, token2]) {
        await erc20.$_mint(this.account, value);
        await erc20.$_approve(this.account, this.paymaster, ethers.MaxUint256);
      }

      // Price below token2's minimum (2), but accepted by the default token (which has no minimum).
      const tokenPerNative = 1n * ethers.WeiPerEther;

      // Same price, token2 selected: rejected because 1 < token2's minimum (2).
      const rejected = await this.account
        .createUserOp(this.userOp)
        .then(op => this.paymasterSignUserOp(op, { tokenPerNative, erc20: token2 }))
        .then(op => this.signUserOp(op));

      await expect(ethers.predeploy.entrypoint.v09.handleOps([rejected.packed], this.receiver))
        .to.be.revertedWithCustomError(ethers.predeploy.entrypoint.v09, 'FailedOp')
        .withArgs(0n, 'AA34 signature error');

      // Same op, same price, but the default token: sponsored because it keeps the default minimum of 0.
      const accepted = await this.account
        .createUserOp(this.userOp)
        .then(op => this.paymasterSignUserOp(op, { tokenPerNative }))
        .then(op => this.signUserOp(op));

      await expect(ethers.predeploy.entrypoint.v09.handleOps([accepted.packed], this.receiver))
        .to.emit(this.paymaster, 'UserOperationSponsored')
        .withArgs(accepted.hash(), this.token, anyValue, tokenPerNative);
    });
  });

  describe('withdraw ERC-20 tokens', function () {
    beforeEach(async function () {
      await this.token.$_mint(this.paymaster, value);
    });

    it('withdraw some token', async function () {
      await expect(
        this.paymaster.connect(this.admin).withdrawTokens(this.token, this.receiver, 10n),
      ).to.changeTokenBalances(ethers, this.token, [this.paymaster, this.receiver], [-10n, 10n]);
    });

    it('withdraw all token', async function () {
      await expect(
        this.paymaster.connect(this.admin).withdrawTokens(this.token, this.receiver, ethers.MaxUint256),
      ).to.changeTokenBalances(ethers, this.token, [this.paymaster, this.receiver], [-value, value]);
    });

    it('only admin can withdraw', async function () {
      await expect(this.paymaster.connect(this.other).withdrawTokens(this.token, this.receiver, 10n)).to.revert(ethers);
    });
  });

  describe('edge cases', function () {
    it('_postOpGasPenalty prices the whole unused gas, without the EntryPoint threshold relief', async function () {
      // The argument is an upper bound on the unused gas, so claiming the EntryPoint's 40_000 gas relief here
      // could price the charge below what the EntryPoint actually debits.
      await expect(this.paymaster.$_postOpGasPenalty(0n)).to.eventually.equal(0n);
      await expect(this.paymaster.$_postOpGasPenalty(40_000n)).to.eventually.equal(4_000n);
      await expect(this.paymaster.$_postOpGasPenalty(1_000_000n)).to.eventually.equal(100_000n);
    });

    it('_postOpGasBudget defaults to _postOpCost', async function () {
      const signedUserOp = await this.account
        .createUserOp({ ...this.userOp, paymaster: this.paymaster })
        .then(op => this.paymasterSignUserOp(op))
        .then(op => this.signUserOp(op));

      await expect(this.paymaster.$_postOpGasBudget(signedUserOp.packed, this.account)).to.eventually.equal(
        await this.paymaster.$_postOpCost(),
      );
    });

    it('_refund bills the creation of the prefunder balance slot', async function () {
      await this.token.$_mint(this.paymaster, value);

      const refund = prefunder =>
        this.paymaster.$_refund(this.token, ethers.WeiPerEther, 30_000n, 1n, prefunder, 1_000_000n, '0x');

      // `other` has no tokens: the refund creates its balance slot, which costs at least 20_000 gas.
      const tx = await refund(this.other);
      const refunded = await this.token.balanceOf(this.other);
      expect(refunded).to.be.lessThan(1_000_000n - 30_000n - 20_000n);
      await expect(tx)
        .to.emit(this.paymaster, 'return$_refund')
        .withArgs(true, 1_000_000n - refunded);

      // `other` now has tokens: only the requested amount is billed.
      await expect(refund(this.other)).to.changeTokenBalance(ethers, this.token, this.other, 1_000_000n - 30_000n);
    });

    it('_refund never bills more than the prefund', async function () {
      await this.token.$_mint(this.paymaster, value);

      // The slot creation is worth more than the 10 units left to refund: only the first unit is sent.
      await expect(
        this.paymaster.$_refund(this.token, ethers.WeiPerEther, 30_000n, 1n, this.other, 30_010n, '0x'),
      ).to.changeTokenBalance(ethers, this.token, this.other, 1n);
    });

    it('_erc20Cost returns max uint256 without reverting when muldiv overflows', async function () {
      const tokenPerNative = ethers.MaxUint256;
      const nativeCost = ethers.MaxUint256;

      await expect(this.paymaster.$_erc20Cost(nativeCost, tokenPerNative)).to.eventually.equal(ethers.MaxUint256);
    });

    it('_erc20Cost rounds up without overflowing when the ceil result saturates', async function () {
      // Values provided here make the floor division land exactly on type(uint256).max with a non-zero remainder.
      // We check that the saturating addition that implements the rounding up does not overflow like the default
      // `Math.mulDiv(..., Math.Rounding.Ceil)` would.
      const denominator = await this.paymaster.$_tokenPerNativeDenominator();
      const tokenPerNative = denominator + 1n;
      const nativeCost = 0xffffffffffffffed8da22e2dbc54606ce862ed069eb19350550de6906b1de3b1n;

      await expect(this.paymaster.$_erc20Cost(nativeCost, tokenPerNative)).to.eventually.equal(ethers.MaxUint256);
    });

    it('_validatePaymasterUserOp fails early when _erc20Cost saturates to max', async function () {
      await this.token.$_mint(this.account, ethers.MaxUint256);
      await this.token.$_approve(this.account, this.paymaster, ethers.MaxUint256);

      const userOpPromise = this.account.createUserOp({ ...this.userOp, paymaster: this.paymaster });

      // Validation fails early with saturated maxCost
      {
        const signedUserOp = await userOpPromise
          .then(op => this.paymasterSignUserOp(op, { tokenPerNative: ethers.MaxUint256 }))
          .then(op => this.signUserOp(op));

        // Max cost is 1Ξ, which translates to "tokenPerNative" tokens -- here explicitly set to max value which causes the erc20Cost to saturate.
        await expect(
          this.paymaster.$_validatePaymasterUserOp(signedUserOp.packed, await signedUserOp.hash(), ethers.WeiPerEther),
        )
          .to.emit(this.paymaster, 'return$_validatePaymasterUserOp')
          .withArgs('0x', packValidationData(0n, 0n, false));
      }

      // Otherwise validation passes
      {
        const signedUserOp = await userOpPromise
          .then(op => this.paymasterSignUserOp(op))
          .then(op => this.signUserOp(op));

        // Max cost is 1Ξ, which translates to "tokenPerNative" tokens -- here default value = 1 token, no saturation
        await expect(
          this.paymaster.$_validatePaymasterUserOp(signedUserOp.packed, await signedUserOp.hash(), ethers.WeiPerEther),
        )
          .to.emit(this.paymaster, 'return$_validatePaymasterUserOp')
          .withArgs(anyValue, packValidationData(0n, 0n, true));
      }
    });
  });
});
