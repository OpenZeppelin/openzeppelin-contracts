import { expect } from 'chai';

import { MAX_UINT48 } from '../../helpers/constants';

export function shouldBehaveLikeERC6372(mode = 'blockNumber') {
  describe(`ERC-6372 behavior in ${mode} mode`, function () {
    beforeEach(async function () {
      this.mock = this.mock ?? this.token ?? this.votes;
    });

    describe('clock()', function () {
      it('returns the current timepoint', async function () {
        const expectedClock = await this.helpers.time.clock[mode]();
        await expect(this.mock.clock()).to.eventually.equal(expectedClock);
      });

      it('does not return zero', async function () {
        await expect(this.mock.clock()).to.eventually.be.gt(0n);
      });

      it('increases when a block is mined', async function () {
        const before = await this.mock.clock();
        await this.networkHelpers.mine();
        await expect(this.mock.clock()).to.eventually.be.gt(before);
      });

      it('fits within the uint48 range', async function () {
        await expect(this.mock.clock()).to.eventually.be.lte(MAX_UINT48);
      });
    });

    describe('CLOCK_MODE()', function () {
      it('returns the canonical string for the mode', async function () {
        const expected = mode === 'blockNumber' ? 'mode=blocknumber&from=default' : 'mode=timestamp';
        await expect(this.mock.CLOCK_MODE()).to.eventually.equal(expected);
      });

      it('parses as expected using URLSearchParams', async function () {
        const parsed = await this.mock.CLOCK_MODE().then(res => new URLSearchParams(res));
        const expected = mode === 'blockNumber' ? { mode: 'blocknumber', from: 'default' } : { mode: 'timestamp' };
        expect(Object.fromEntries(parsed)).to.deep.equal(expected);
      });
    });
  });
}
