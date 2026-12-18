import { network } from 'hardhat';
import { expect } from 'chai';
import { anyValue } from '@nomicfoundation/hardhat-ethers-chai-matchers/withArgs';
import { PANIC_CODES } from '@nomicfoundation/hardhat-ethers-chai-matchers/panic';
import { ProposalState, VoteType } from '../../helpers/enums';
import { GovernorHelper, timelockSalt } from '../../helpers/governance';

const connection = await network.create();
const {
  ethers,
  networkHelpers: { loadFixture },
} = connection;

const TOKENS = [
  { Token: '$ERC20Votes', mode: 'blockNumber' },
  { Token: '$ERC20VotesTimestampMock', mode: 'timestamp' },
];

const DEFAULT_ADMIN_ROLE = ethers.ZeroHash;
const PROPOSER_ROLE = ethers.id('PROPOSER_ROLE');
const EXECUTOR_ROLE = ethers.id('EXECUTOR_ROLE');
const CANCELLER_ROLE = ethers.id('CANCELLER_ROLE');

const name = 'OZ-Governor';
const version = '1';
const tokenName = 'MockToken';
const tokenSymbol = 'MTKN';
const tokenSupply = ethers.parseEther('100');
const votingDelay = 4n;
const votingPeriod = 16n;
const value = ethers.parseEther('1');
const delay = 3600n;

// Drives the proposal configured in `beforeEach` (available as `ctx.proposal` /
// `ctx.helper`) through voting until it reaches the Succeeded state. Assumes
// the proposal has already been proposed; it does not queue or execute it.
async function voteToSucceeded(ctx) {
  await ctx.helper.waitForSnapshot();
  await ctx.helper.connect(ctx.voter1).vote({ support: VoteType.For });
  await ctx.helper.connect(ctx.voter2).vote({ support: VoteType.For });
  await ctx.helper.connect(ctx.voter3).vote({ support: VoteType.Against });
  await ctx.helper.connect(ctx.voter4).vote({ support: VoteType.Abstain });
  // The proposal is still Active at exactly the deadline; it only becomes
  // Succeeded once the clock moves strictly past it.
  await ctx.helper.waitForDeadline(1n);

  expect(await ctx.mock.state(ctx.proposal.id)).to.equal(
    ProposalState.Succeeded,
    'proposal should be Succeeded once voting ends',
  );
}

// Queues the proposal configured in `beforeEach` by id and asserts the
// resulting Queued state. Assumes the proposal is Succeeded.
async function queueById(ctx) {
  await ctx.mock.queue(ctx.proposal.id);
  expect(await ctx.mock.state(ctx.proposal.id)).to.equal(ProposalState.Queued, 'proposal should be Queued after queue');
}

// Executes the proposal configured in `beforeEach` by id (after its timelock
// delay) and asserts the resulting Executed state. Assumes the proposal is Queued.
async function executeById(ctx) {
  await ctx.helper.waitForEta();
  await ctx.mock.execute(ctx.proposal.id);
  expect(await ctx.mock.state(ctx.proposal.id)).to.equal(
    ProposalState.Executed,
    'proposal should be Executed after execute',
  );
}

describe('GovernorStorage', function () {
  for (const { Token, mode } of TOKENS) {
    const fixture = async () => {
      const [deployer, owner, proposer, voter1, voter2, voter3, voter4] = await ethers.getSigners();
      const receiver = await ethers.deployContract('CallReceiverMock');

      const token = await ethers.deployContract(Token, [tokenName, tokenSymbol, tokenName, version]);
      const timelock = await ethers.deployContract('TimelockController', [delay, [], [], deployer]);
      const mock = await ethers.deployContract('$GovernorStorageMock', [
        name,
        votingDelay,
        votingPeriod,
        0n,
        timelock,
        token,
        0n,
      ]);

      await owner.sendTransaction({ to: timelock, value });
      await token.$_mint(owner, tokenSupply);
      await timelock.grantRole(PROPOSER_ROLE, mock);
      await timelock.grantRole(PROPOSER_ROLE, owner);
      await timelock.grantRole(CANCELLER_ROLE, mock);
      await timelock.grantRole(CANCELLER_ROLE, owner);
      await timelock.grantRole(EXECUTOR_ROLE, ethers.ZeroAddress);
      await timelock.revokeRole(DEFAULT_ADMIN_ROLE, deployer);

      const helper = new GovernorHelper(connection, mock, mode);
      await helper.connect(owner).delegate({ token, to: voter1, value: ethers.parseEther('10') });
      await helper.connect(owner).delegate({ token, to: voter2, value: ethers.parseEther('7') });
      await helper.connect(owner).delegate({ token, to: voter3, value: ethers.parseEther('5') });
      await helper.connect(owner).delegate({ token, to: voter4, value: ethers.parseEther('2') });

      return { deployer, owner, proposer, voter1, voter2, voter3, voter4, receiver, token, timelock, mock, helper };
    };

    describe(`using ${Token}`, function () {
      beforeEach(async function () {
        Object.assign(this, connection, await loadFixture(fixture));
        // initiate fresh proposal
        this.proposal = this.helper.setProposal(
          [
            {
              target: this.receiver.target,
              data: this.receiver.interface.encodeFunctionData('mockFunction'),
              value,
            },
          ],
          '<proposal description>',
        );
        this.proposal.timelockid = await this.timelock.hashOperationBatch(
          ...this.proposal.shortProposal.slice(0, 3),
          ethers.ZeroHash,
          timelockSalt(this.mock.target, this.proposal.shortProposal[3]),
        );
      });

      describe('proposal indexing', function () {
        it('reports zero proposals and reverts lookups before any proposal exists', async function () {
          expect(await this.mock.proposalCount(), 'no proposal should be stored yet').to.equal(0n);

          await expect(this.mock.proposalDetailsAt(0n)).to.be.revertedWithPanic(PANIC_CODES.ARRAY_ACCESS_OUT_OF_BOUNDS);

          await expect(this.mock.proposalDetails(this.proposal.id))
            .to.be.revertedWithCustomError(this.mock, 'GovernorNonexistentProposal')
            .withArgs(this.proposal.id);
        });

        it('indexes a proposal once it is created', async function () {
          await this.helper.propose();

          expect(await this.mock.proposalCount(), 'exactly one proposal should be stored').to.equal(1n);

          expect(await this.mock.proposalDetailsAt(0n)).to.deep.equal([
            this.proposal.id,
            this.proposal.targets,
            this.proposal.values,
            this.proposal.data,
            this.proposal.descriptionHash,
          ]);

          expect(await this.mock.proposalDetails(this.proposal.id)).to.deep.equal([
            this.proposal.targets,
            this.proposal.values,
            this.proposal.data,
            this.proposal.descriptionHash,
          ]);
        });
      });

      describe('multiple proposals', function () {
        it('indexes two distinct proposals independently', async function () {
          // First proposal: configured in `beforeEach`. Capture its details
          // before reusing the helper for the second proposal.
          await this.helper.propose();
          const firstId = this.proposal.id;
          const firstTargets = [...this.proposal.targets];
          const firstValues = [...this.proposal.values];
          const firstData = [...this.proposal.data];
          const firstDescriptionHash = this.proposal.descriptionHash;

          // Second proposal: same action, different description, so it gets a
          // distinct proposal id and its own storage slot.
          this.helper.setProposal(
            [
              {
                target: this.receiver.target,
                data: this.receiver.interface.encodeFunctionData('mockFunction'),
                value,
              },
            ],
            '<second proposal description>',
          );
          const secondId = this.proposal.id;
          await this.helper.propose();

          expect(firstId).to.not.equal(secondId, 'the two proposals should have distinct ids');
          expect(await this.mock.proposalCount(), 'both proposals should be stored').to.equal(2n);

          // Each index returns its own proposal, in creation order.
          expect(await this.mock.proposalDetailsAt(0n)).to.deep.equal([
            firstId,
            firstTargets,
            firstValues,
            firstData,
            firstDescriptionHash,
          ]);
          expect(await this.mock.proposalDetailsAt(1n)).to.deep.equal([
            secondId,
            this.proposal.targets,
            this.proposal.values,
            this.proposal.data,
            this.proposal.descriptionHash,
          ]);

          // Lookup by id agrees with lookup by index for the second proposal.
          expect(await this.mock.proposalDetails(secondId)).to.deep.equal([
            this.proposal.targets,
            this.proposal.values,
            this.proposal.data,
            this.proposal.descriptionHash,
          ]);
        });
      });

      describe('invalid proposal data', function () {
        it('reverts when proposing with no actions', async function () {
          this.helper.setProposal([], '<proposal description>');

          await expect(this.helper.propose())
            .to.be.revertedWithCustomError(this.mock, 'GovernorInvalidProposalLength')
            .withArgs(0n, 0n, 0n);

          expect(await this.mock.proposalCount(), 'a reverted proposal must not be stored').to.equal(0n);
        });

        it('reverts when proposing with mismatched array lengths (no targets)', async function () {
          this.helper.setProposal(
            {
              targets: [],
              values: [0n],
              data: [this.receiver.interface.encodeFunctionData('mockFunction')],
            },
            '<proposal description>',
          );

          await expect(this.helper.propose())
            .to.be.revertedWithCustomError(this.mock, 'GovernorInvalidProposalLength')
            .withArgs(0n, 1n, 1n);

          expect(await this.mock.proposalCount(), 'a reverted proposal must not be stored').to.equal(0n);
        });

        it('reverts when proposing with mismatched array lengths (no values)', async function () {
          this.helper.setProposal(
            {
              targets: [this.receiver.target],
              values: [],
              data: [this.receiver.interface.encodeFunctionData('mockFunction')],
            },
            '<proposal description>',
          );

          await expect(this.helper.propose())
            .to.be.revertedWithCustomError(this.mock, 'GovernorInvalidProposalLength')
            .withArgs(1n, 1n, 0n);

          expect(await this.mock.proposalCount(), 'a reverted proposal must not be stored').to.equal(0n);
        });

        it('reverts when reading an index equal to the proposal count', async function () {
          await this.helper.propose();

          expect(await this.mock.proposalCount(), 'exactly one proposal should be stored').to.equal(1n);

          // Index 1 is out of bounds once a single proposal exists (valid
          // indexes are 0..count-1); the stored proposal itself is unaffected.
          await expect(this.mock.proposalDetailsAt(1n)).to.be.revertedWithPanic(PANIC_CODES.ARRAY_ACCESS_OUT_OF_BOUNDS);

          expect(await this.mock.proposalDetailsAt(0n)).to.deep.equal([
            this.proposal.id,
            this.proposal.targets,
            this.proposal.values,
            this.proposal.data,
            this.proposal.descriptionHash,
          ]);
        });
      });

      describe('state transitions under error conditions', function () {
        it('reverts when queueing a pending proposal', async function () {
          await this.helper.propose();

          // Queueing requires the Succeeded state; a freshly created proposal is Pending.
          await expect(this.mock.queue(this.proposal.id))
            .to.be.revertedWithCustomError(this.mock, 'GovernorUnexpectedProposalState')
            .withArgs(
              this.proposal.id,
              ProposalState.Pending,
              GovernorHelper.proposalStatesToBitMap([ProposalState.Succeeded]),
            );
        });

        it('reverts when queueing an active proposal', async function () {
          await this.helper.propose();
          // The proposal is still Pending at exactly the snapshot; it only
          // becomes Active once the clock moves strictly past it.
          await this.helper.waitForSnapshot(1n);

          expect(await this.mock.state(this.proposal.id), 'proposal should be Active once voting starts').to.equal(
            ProposalState.Active,
          );

          await expect(this.mock.queue(this.proposal.id))
            .to.be.revertedWithCustomError(this.mock, 'GovernorUnexpectedProposalState')
            .withArgs(
              this.proposal.id,
              ProposalState.Active,
              GovernorHelper.proposalStatesToBitMap([ProposalState.Succeeded]),
            );
        });

        it('reverts when executing a succeeded proposal before it is queued', async function () {
          await this.helper.propose();
          await voteToSucceeded(this);

          // This governor queues through a timelock, so execution requires the Queued state.
          await expect(this.mock.execute(this.proposal.id))
            .to.be.revertedWithCustomError(this.mock, 'GovernorUnexpectedProposalState')
            .withArgs(
              this.proposal.id,
              ProposalState.Succeeded,
              GovernorHelper.proposalStatesToBitMap([ProposalState.Queued]),
            );
        });

        it('reverts when queueing an already queued proposal', async function () {
          await this.helper.propose();
          await voteToSucceeded(this);
          await queueById(this);

          // Queueing requires the Succeeded state; after queueing the proposal is Queued.
          await expect(this.mock.queue(this.proposal.id))
            .to.be.revertedWithCustomError(this.mock, 'GovernorUnexpectedProposalState')
            .withArgs(
              this.proposal.id,
              ProposalState.Queued,
              GovernorHelper.proposalStatesToBitMap([ProposalState.Succeeded]),
            );
        });

        it('reverts when cancelling an executed proposal', async function () {
          // The proposer proposes so they are the only account allowed to cancel.
          await this.helper.connect(this.proposer).propose();
          await voteToSucceeded(this);
          await queueById(this);
          await executeById(this);

          // NOTE: the public `cancel` first checks `_validateCancel`, which only
          // allows the proposer while the proposal is Pending. An executed
          // proposal therefore fails that gate with `GovernorUnableToCancel`
          // before reaching the state-bitmap check inside `_cancel`.
          await expect(this.mock.connect(this.proposer).cancel(this.proposal.id))
            .to.be.revertedWithCustomError(this.mock, 'GovernorUnableToCancel')
            .withArgs(this.proposal.id, this.proposer);
        });
      });

      it('queues and executes a succeeded proposal by id', async function () {
        await this.helper.propose();
        await voteToSucceeded(this);

        await expect(this.mock.queue(this.proposal.id))
          .to.emit(this.mock, 'ProposalQueued')
          .withArgs(this.proposal.id, anyValue)
          .to.emit(this.timelock, 'CallScheduled')
          .withArgs(this.proposal.timelockid, ...Array(6).fill(anyValue))
          .to.emit(this.timelock, 'CallSalt')
          .withArgs(this.proposal.timelockid, anyValue);

        await this.helper.waitForEta();

        await expect(this.mock.execute(this.proposal.id))
          .to.emit(this.mock, 'ProposalExecuted')
          .withArgs(this.proposal.id)
          .to.emit(this.timelock, 'CallExecuted')
          .withArgs(this.proposal.timelockid, ...Array(4).fill(anyValue))
          .to.emit(this.receiver, 'MockFunctionCalled');
      });

      it('cancels a pending proposal by id', async function () {
        await this.helper.connect(this.proposer).propose();
        await expect(this.mock.connect(this.proposer).cancel(this.proposal.id))
          .to.emit(this.mock, 'ProposalCanceled')
          .withArgs(this.proposal.id);
      });

      describe('with a nonexistent proposal id', function () {
        it('reverts when queueing a nonexistent proposal', async function () {
          await expect(this.mock.queue(this.proposal.id))
            .to.be.revertedWithCustomError(this.mock, 'GovernorNonexistentProposal')
            .withArgs(this.proposal.id);
        });

        it('reverts when executing a nonexistent proposal', async function () {
          await expect(this.mock.execute(this.proposal.id))
            .to.be.revertedWithCustomError(this.mock, 'GovernorNonexistentProposal')
            .withArgs(this.proposal.id);
        });

        it('reverts when cancelling a nonexistent proposal', async function () {
          await expect(this.mock.cancel(this.proposal.id))
            .to.be.revertedWithCustomError(this.mock, 'GovernorNonexistentProposal')
            .withArgs(this.proposal.id);
        });
      });
    });
  }
});
