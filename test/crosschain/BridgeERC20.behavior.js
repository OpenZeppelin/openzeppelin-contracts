import { ethers } from 'ethers';
import { expect } from 'chai';
import { anyValue } from '@nomicfoundation/hardhat-ethers-chai-matchers/withArgs';

const amount = 100n;

export function shouldBehaveLikeBridgeERC20({ chainAIsCustodial = false, chainBIsCustodial = false } = {}) {
  describe('bridge ERC20 like', function () {
    beforeEach(function () {
      // helper
      this.encodePayload = (from, to, amount) =>
        ethers.AbiCoder.defaultAbiCoder().encode(
          ['bytes', 'bytes', 'uint256'],
          [this.helpers.chain.toErc7930(from), to.target ?? to.address ?? to, amount],
        );
    });

    it('bridge setup', async function () {
      await expect(this.bridgeA.getLink(this.helpers.chain.erc7930)).to.eventually.deep.equal([
        this.gateway.target,
        this.helpers.chain.toErc7930(this.bridgeB),
      ]);
      await expect(this.bridgeB.getLink(this.helpers.chain.erc7930)).to.eventually.deep.equal([
        this.gateway.target,
        this.helpers.chain.toErc7930(this.bridgeA),
      ]);
    });

    it('crosschain send (both direction)', async function () {
      const [alice, bruce, chris] = this.accounts;

      await this.tokenA.$_mint(alice, amount);
      await this.tokenA.connect(alice).approve(this.bridgeA, ethers.MaxUint256);

      // Alice sends tokens from chain A to Bruce on chain B.
      await expect(this.bridgeA.connect(alice).crosschainTransfer(this.helpers.chain.toErc7930(bruce), amount))
        // bridge on chain A takes custody of the funds
        .to.emit(this.tokenA, 'Transfer')
        .withArgs(alice, chainAIsCustodial ? this.bridgeA : ethers.ZeroAddress, amount)
        // crosschain transfer sent
        .to.emit(this.bridgeA, 'CrosschainFungibleTransferSent')
        .withArgs(anyValue, alice, this.helpers.chain.toErc7930(bruce), amount)
        // ERC-7786 event
        .to.emit(this.gateway, 'MessageSent')
        // crosschain transfer received
        .to.emit(this.bridgeB, 'CrosschainFungibleTransferReceived')
        .withArgs(anyValue, this.helpers.chain.toErc7930(alice), bruce, amount)
        // crosschain mint event
        .to.emit(this.tokenB, 'CrosschainMint')
        .withArgs(bruce, amount, this.bridgeB)
        // tokens are minted on chain B
        .to.emit(this.tokenB, 'Transfer')
        .withArgs(chainBIsCustodial ? this.bridgeB : ethers.ZeroAddress, bruce, amount);

      // Bruce sends tokens from chain B to Chris on chain A.
      await expect(this.bridgeB.connect(bruce).crosschainTransfer(this.helpers.chain.toErc7930(chris), amount))
        // tokens are burned on chain B
        .to.emit(this.tokenB, 'Transfer')
        .withArgs(bruce, chainBIsCustodial ? this.bridgeB : ethers.ZeroAddress, amount)
        // crosschain burn event
        .to.emit(this.tokenB, 'CrosschainBurn')
        .withArgs(bruce, amount, this.bridgeB)
        // crosschain transfer sent
        .to.emit(this.bridgeB, 'CrosschainFungibleTransferSent')
        .withArgs(anyValue, bruce, this.helpers.chain.toErc7930(chris), amount)
        // ERC-7786 event
        .to.emit(this.gateway, 'MessageSent')
        // crosschain transfer received
        .to.emit(this.bridgeA, 'CrosschainFungibleTransferReceived')
        .withArgs(anyValue, this.helpers.chain.toErc7930(bruce), chris, amount)
        // bridge on chain A releases custody of the funds
        .to.emit(this.tokenA, 'Transfer')
        .withArgs(chainAIsCustodial ? this.bridgeA : ethers.ZeroAddress, chris, amount);
    });

    describe('invalid transfer', function () {
      it('reverts if the address part of the interoperable address is empty', async function () {
        const [alice] = this.accounts;

        await this.tokenA.$_mint(alice, amount);
        await this.tokenA.connect(alice).approve(this.bridgeA, ethers.MaxUint256);

        await expect(
          this.bridgeA.connect(alice).crosschainTransfer(this.helpers.chain.toErc7930(undefined), amount), // No address
        ).to.be.revertedWithCustomError(this.bridgeA, 'CrosschainFungibleInvalidAddress');
      });

      it('reverts if the address part of the interoperable address has an invalid length', async function () {
        const [alice] = this.accounts;
        const to = this.helpers.chain.toErc7930(ethers.zeroPadValue(alice.address, 32)); // 32-byte EVM address

        await this.tokenA.$_mint(alice, amount);
        await this.tokenA.connect(alice).approve(this.bridgeA, ethers.MaxUint256);

        await expect(this.bridgeA.connect(alice).crosschainTransfer(to, amount)).to.be.revertedWithCustomError(
          this.bridgeA,
          'CrosschainFungibleInvalidAddress',
        );
      });

      it('reverts if the receiver is the zero EVM address', async function () {
        const [alice] = this.accounts;
        const to = this.helpers.chain.toErc7930(ethers.ZeroAddress);

        await this.tokenA.$_mint(alice, amount);
        await this.tokenA.connect(alice).approve(this.bridgeA, ethers.MaxUint256);

        await expect(this.bridgeA.connect(alice).crosschainTransfer(to, amount)).to.be.revertedWithCustomError(
          this.bridgeA,
          'CrosschainFungibleInvalidAddress',
        );
      });
    });

    describe('restrictions', function () {
      beforeEach(async function () {
        await this.tokenA.$_mint(this.bridgeA, 1_000_000_000n);
      });

      it('only gateway can relay messages', async function () {
        const [notGateway] = this.accounts;

        await expect(
          this.bridgeA
            .connect(notGateway)
            .receiveMessage(
              ethers.ZeroHash,
              this.helpers.chain.toErc7930(this.tokenB),
              this.encodePayload(notGateway, notGateway, amount),
            ),
        )
          .to.be.revertedWithCustomError(this.bridgeA, 'ERC7786RecipientUnauthorizedGateway')
          .withArgs(notGateway, this.helpers.chain.toErc7930(this.tokenB));
      });

      it('only counterpart can send a crosschain message', async function () {
        const [invalid] = this.accounts;

        await expect(
          this.gateway
            .connect(invalid)
            .sendMessage(this.helpers.chain.toErc7930(this.bridgeA), this.encodePayload(invalid, invalid, amount), []),
        )
          .to.be.revertedWithCustomError(this.bridgeA, 'ERC7786RecipientUnauthorizedGateway')
          .withArgs(this.gateway, this.helpers.chain.toErc7930(invalid));
      });
    });

    describe('reconfiguration', function () {
      it('updating a link emits an event', async function () {
        const newGateway = await this.ethers.deployContract('$ERC7786GatewayMock');
        const newCounterpart = this.helpers.chain.toErc7930(this.accounts[0]);

        await expect(this.bridgeA.$_setLink(newGateway, newCounterpart, true))
          .to.emit(this.bridgeA, 'LinkRegistered')
          .withArgs(newGateway, newCounterpart);

        await expect(this.bridgeA.getLink(this.helpers.chain.erc7930)).to.eventually.deep.equal([
          newGateway.target,
          newCounterpart,
        ]);
      });

      describe('grace period for the previous link', function () {
        const gracePeriod = 3600n;

        beforeEach(async function () {
          const [alice, bruce] = this.accounts;

          // Bruce gets tokens on chain B, so he can send them back to chain A
          await this.tokenA.$_mint(alice, amount);
          await this.tokenA.connect(alice).approve(this.bridgeA, ethers.MaxUint256);
          await this.bridgeA.connect(alice).crosschainTransfer(this.helpers.chain.toErc7930(bruce), amount);

          this.newGateway = await this.ethers.deployContract('$ERC7786GatewayMock');
          this.newCounterpart = this.helpers.chain.toErc7930(this.accounts[0]);
        });

        it('without grace period, the previous link is rejected immediately', async function () {
          const [, bruce, chris] = this.accounts;

          await this.bridgeA.$_setLink(this.newGateway, this.newCounterpart, true);

          await expect(this.bridgeA.getPreviousLink(this.helpers.chain.erc7930)).to.eventually.deep.equal([
            ethers.ZeroAddress,
            '0x',
            0n,
          ]);
          await expect(this.bridgeB.connect(bruce).crosschainTransfer(this.helpers.chain.toErc7930(chris), amount))
            .to.be.revertedWithCustomError(this.bridgeA, 'ERC7786RecipientUnauthorizedGateway')
            .withArgs(this.gateway, this.helpers.chain.toErc7930(this.bridgeB));
        });

        it('with grace period, the previous link is accepted until expiry', async function () {
          const [, bruce, chris] = this.accounts;

          await this.bridgeA['$_setLink(address,bytes,bool,uint32)'](
            this.newGateway,
            this.newCounterpart,
            true,
            gracePeriod,
          );
          const expiry = (await this.helpers.time.clock.timestamp()) + gracePeriod;

          await expect(this.bridgeA.getPreviousLink(this.helpers.chain.erc7930)).to.eventually.deep.equal([
            this.gateway.target,
            this.helpers.chain.toErc7930(this.bridgeB),
            expiry,
          ]);

          // In-flight message from the previous link is still accepted
          await expect(
            this.bridgeB.connect(bruce).crosschainTransfer(this.helpers.chain.toErc7930(chris), amount / 2n),
          ).to.emit(this.bridgeA, 'CrosschainFungibleTransferReceived');

          // After expiry, the previous link is rejected
          await this.helpers.time.increaseTo.timestamp(expiry);
          await expect(this.bridgeB.connect(bruce).crosschainTransfer(this.helpers.chain.toErc7930(chris), amount / 2n))
            .to.be.revertedWithCustomError(this.bridgeA, 'ERC7786RecipientUnauthorizedGateway')
            .withArgs(this.gateway, this.helpers.chain.toErc7930(this.bridgeB));
        });

        it('only the last replaced link is kept', async function () {
          const [, bruce, chris] = this.accounts;

          await this.bridgeA['$_setLink(address,bytes,bool,uint32)'](
            this.newGateway,
            this.newCounterpart,
            true,
            gracePeriod,
          );
          await this.bridgeA['$_setLink(address,bytes,bool,uint32)'](
            this.newGateway,
            this.helpers.chain.toErc7930(chris),
            true,
            gracePeriod,
          );

          await expect(this.bridgeB.connect(bruce).crosschainTransfer(this.helpers.chain.toErc7930(chris), amount))
            .to.be.revertedWithCustomError(this.bridgeA, 'ERC7786RecipientUnauthorizedGateway')
            .withArgs(this.gateway, this.helpers.chain.toErc7930(this.bridgeB));
        });
      });

      it('cannot override configuration is "allowOverride" is false', async function () {
        const newGateway = await this.ethers.deployContract('$ERC7786GatewayMock');
        const newCounterpart = this.helpers.chain.toErc7930(this.accounts[0]);

        await expect(this.bridgeA.$_setLink(newGateway, newCounterpart, false))
          .to.be.revertedWithCustomError(this.bridgeA, 'LinkAlreadyRegistered')
          .withArgs(this.helpers.chain.erc7930);
      });

      it('reject counterpart with invalid address length', async function () {
        const newGateway = await this.ethers.deployContract('$ERC7786GatewayMock');
        const newCounterpart = this.helpers.chain.toErc7930(ethers.zeroPadValue(this.accounts[0].address, 32)); // 32-byte EVM address

        await expect(this.bridgeA.$_setLink(newGateway, newCounterpart, true))
          .to.be.revertedWithCustomError(this.bridgeA, 'InteroperableAddressParsingError')
          .withArgs(newCounterpart);
      });

      it('reject invalid gateway', async function () {
        const notAGateway = this.accounts[0];
        const newCounterpart = this.helpers.chain.toErc7930(this.accounts[0]);

        await expect(this.bridgeA.$_setLink(notAGateway, newCounterpart, false)).to.be.revertedWithoutReason(ethers);
      });
    });
  });
}
