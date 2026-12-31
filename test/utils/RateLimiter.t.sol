// SPDX-License-Identifier: MIT

pragma solidity ^0.8.31;

import {Test} from "forge-std/Test.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {RateLimiter} from "@openzeppelin/contracts/utils/RateLimiter.sol";

contract RateLimiterTest is Test {
    using RateLimiter for *;

    uint256 internal constant _STEPS = 16;
    uint256 internal constant _START = 1_000_000;
    bytes32 internal constant _KEY = bytes32(0);

    RateLimiter.RefillingBucket internal _bucket;
    RateLimiter.SlidingWindow internal _window;

    function setUp() public {
        vm.warp(_START);
    }

    /// @dev Over any period, a bucket never releases more than its capacity plus what refills during that period.
    function testRefillingBucketNeverOverCredits(
        uint48 window,
        uint208 capacity,
        uint48[_STEPS] memory delays,
        uint256[_STEPS] memory quantities,
        bool[_STEPS] memory syncs
    ) public {
        window = uint48(bound(window, 1, 365 days));
        capacity = uint208(bound(capacity, 1, 1e30));
        _bucket.updateSettings(window, capacity);

        uint256 consumed = 0;
        for (uint256 i = 0; i < _STEPS; ++i) {
            vm.warp(block.timestamp + bound(delays[i], 0, window));

            (uint256 used, uint256 available) = _bucket.state(_KEY);
            assertEq(used + available, capacity);

            uint256 quantity = bound(quantities[i], 0, available + 1);
            bool success = _bucket.tryConsume(_KEY, quantity);
            assertEq(success, quantity <= available);
            if (success) consumed += quantity;

            // Refill cannot be accelerated by syncing.
            if (syncs[i]) _bucket.sync(_KEY);

            assertLe(consumed, capacity + Math.mulDiv(block.timestamp - _START, capacity, window));
        }
    }

    /// @dev Without consumption, the available quantity of a bucket never decreases over time.
    function testRefillingBucketAvailableIsMonotonic(
        uint48 window,
        uint208 capacity,
        uint256 quantity,
        uint48 delay1,
        uint48 delay2
    ) public {
        window = uint48(bound(window, 1, 365 days));
        capacity = uint208(bound(capacity, 1, 1e30));
        _bucket.updateSettings(window, capacity);
        _bucket.consume(_KEY, bound(quantity, 0, capacity));

        vm.warp(block.timestamp + bound(delay1, 0, 2 * uint256(window)));
        uint256 before = _bucket.available(_KEY);
        vm.warp(block.timestamp + bound(delay2, 0, 2 * uint256(window)));
        assertGe(_bucket.available(_KEY), before);
    }

    /// @dev The quantity used by a sliding window is exactly the sum of the consumptions in the last `window` seconds.
    function testSlidingWindowMatchesModel(
        uint48 window,
        uint208 limit,
        uint48[_STEPS] memory delays,
        uint256[_STEPS] memory quantities
    ) public {
        window = uint48(bound(window, 1, 365 days));
        limit = uint208(bound(limit, 1, 1e30));
        _window.updateSettings(window, limit);

        uint256[_STEPS] memory times;
        uint256[_STEPS] memory amounts;

        for (uint256 i = 0; i < _STEPS; ++i) {
            vm.warp(block.timestamp + bound(delays[i], 0, 2 * uint256(window)));

            uint256 expected = 0;
            for (uint256 j = 0; j < i; ++j) {
                if (times[j] + window > block.timestamp) expected += amounts[j];
            }
            assertLe(expected, limit);

            (uint256 used, uint256 available) = _window.state(_KEY);
            assertEq(used, expected);
            assertEq(available, limit - expected);

            uint256 quantity = bound(quantities[i], 0, limit);
            bool success = _window.tryConsume(_KEY, quantity);
            assertEq(success, quantity <= available);

            times[i] = block.timestamp;
            amounts[i] = success ? quantity : 0;
        }
    }
}
