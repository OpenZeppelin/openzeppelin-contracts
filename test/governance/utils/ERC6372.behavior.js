import { expect } from 'chai';

import { MAX_UINT48 } from '../../helpers/constants';

export function shouldBehaveLikeERC6372(mode = 'blockNumber') {
  describe(`ERC-6372 behavior in ${mode} mode`, function () {
    beforeEach(async function () {
      this.mock = this.mock ?? this.token ?? this.votes;
    });

    describe('clock()', function () {
      it('returns the current timepoint of the chain', async function () {
        const currentClock = await this.mock.clock();
        const expectedClock = await this.helpers.time.clock[mode]();
        expect(currentClock).to.equal(expectedClock, `clock() should return the current ${mode} in ${mode} mode`);
      });

      it('never returns zero', async function () {
        const currentClock = await this.mock.clock();
        expect(currentClock).to.be.gt(0n, `clock() must not return 0 in ${mode} mode (see IERC6372)`);
      });

      it('is non-decreasing across mined blocks', async function () {
        const clockBefore = await this.mock.clock();
        await this.networkHelpers.mine();
        const clockAfter = await this.mock.clock();
        expect(clockAfter).to.be.gte(clockBefore, `clock() must be non-decreasing in ${mode} mode`);
      });

      it('fits within the uint48 range', async function () {
        const currentClock = await this.mock.clock();
        expect(currentClock).to.be.lte(MAX_UINT48, `clock() must fit in uint48 in ${mode} mode`);
      });
    });

    describe('CLOCK_MODE()', function () {
      it('returns a non-empty query string', async function () {
        const clockMode = await this.mock.CLOCK_MODE();
        expect(clockMode).to.be.a('string').and.not.empty;
      });

      it('declares the expected mode and from parameters', async function () {
        const clockModeParams = new URLSearchParams(await this.mock.CLOCK_MODE());
        const expectedMode = mode.toLowerCase();
        const expectedFromValue = mode === 'blockNumber' ? 'default' : null;

        expect(clockModeParams.get('mode')).to.equal(expectedMode, `Expected mode to be ${expectedMode}`);
        expect(clockModeParams.get('from')).to.equal(expectedFromValue, `Expected 'from' to be ${expectedFromValue}`);
      });

      it('matches the canonical string for the mode', async function () {
        const clockMode = await this.mock.CLOCK_MODE();
        const expectedClockMode = mode === 'blockNumber' ? 'mode=blocknumber&from=default' : 'mode=timestamp';
        expect(clockMode).to.equal(
          expectedClockMode,
          `Expected CLOCK_MODE() to be '${expectedClockMode}' in ${mode} mode`,
        );
      });

      it('contains no unexpected parameters', async function () {
        const clockModeParams = new URLSearchParams(await this.mock.CLOCK_MODE());
        const expectedKeys = mode === 'blockNumber' ? ['mode', 'from'] : ['mode'];
        expect([...clockModeParams.keys()]).to.have.members(
          expectedKeys,
          `CLOCK_MODE() should only declare ${expectedKeys.join(' and ')} in ${mode} mode`,
        );
      });
    });
  });
}
