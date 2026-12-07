// SPDX-License-Identifier: MIT
// OpenZeppelin Contracts (last updated v5.8.0-rc.0) (token/ERC20/extensions/ERC7540DelayDeposit.sol)

pragma solidity ^0.8.31;

import {IERC6372} from "../../../interfaces/IERC6372.sol";
import {ERC6372Utils} from "../../../utils/ERC6372Utils.sol";
import {Math} from "../../../utils/math/Math.sol";
import {SafeCast} from "../../../utils/math/SafeCast.sol";
import {Checkpoints} from "../../../utils/structs/Checkpoints.sol";
import {Time} from "../../../utils/types/Time.sol";
import {ERC7540} from "./ERC7540.sol";

/**
 * @dev Time-delay fulfillment strategy for asynchronous deposits.
 *
 * Extends {ERC7540} with a deposit flow where requests become claimable automatically after a
 * configurable waiting period. No privileged fulfiller is needed: once the delay elapses, the
 * controller or one of its operators can claim. The exchange rate is computed at claim time using the vault's
 * live {convertToShares}.
 *
 * Production equivalents (redeem side):
 * https://github.com/beefyfinance/beefy-sonic/blob/main/contracts/BeefySonic.sol[BeefySonic],
 * https://github.com/MagmaStaking/contracts-public/blob/live/src/MagmaV2.sol[MagmaV2],
 * https://github.com/tangle-network/tnt-core/blob/main/src/staking/LiquidDelegationVault.sol[Tangle].
 *
 * Requests are tracked using {Checkpoints-Trace208}, storing cumulative deposit amounts keyed by
 * their maturity timepoint. The `requestId` returned by {requestDeposit} equals the absolute
 * timestamp at which the request becomes claimable (`clock() + depositDelay(controller)`).
 *
 * Override {depositDelay} to customize the waiting period (default: 1 hour) and {clock} to
 * change the time source (default: `block.timestamp`).
 *
 * WARNING: Since claims are priced at the live rate, a donation to the vault before a request is claimed
 * lowers the shares it receives, down to zero for small requests. Pending requests are visible for the whole
 * delay and cannot be cancelled, which makes this donation (inflation) attack easier to set up than against a
 * plain {ERC4626}. Consider a non-zero {_decimalsOffset} to make it unprofitable. See the
 * xref:erc4626.adoc#inflation-attack[ERC-4626 inflation attack] guide.
 *
 * NOTE: Deposit claims can be capped per call by overriding {_asyncMaxDeposit} (or {maxDeposit}) to limit {deposit},
 * and {_asyncMaxMint} (or {maxMint}) to limit {mint}. The two limits are independent: capping only one of them
 * leaves the other claim function uncapped. Such overrides MUST only restrict the limit, never return more than
 * the parent implementation: a larger limit lets a controller claim shares for assets it never deposited.
 * {mint} consumes the assets worth the minted shares at the current rate (rounded up), except when it mints all the
 * shares the claimable assets are worth: it then consumes all of them, so no remainder worth less than one share
 * stays in the request.
 *
 * NOTE: This module does not support temporary share custody through {_depositShareOrigin}. The constructor
 * tries to enforce that property, but the check runs once at construction and only sees the value
 * {_depositShareOrigin} returns then, so it cannot catch an override that reads storage written later. Such an
 * override MUST also keep that value constant for the vault's lifetime.
 */
abstract contract ERC7540DelayDeposit is ERC7540, IERC6372 {
    using SafeCast for uint256;
    using Checkpoints for Checkpoints.Trace208;

    mapping(address controller => Checkpoints.Trace208) private _deposits;
    mapping(address controller => uint256) private _claimedDeposits;

    /// @dev Triggered if {_depositShareOrigin} is not address(0), as this is not supported by this module.
    error ERC7540DelayInvalidDepositShareOrigin();

    constructor() {
        require(_depositShareOrigin() == address(0), ERC7540DelayInvalidDepositShareOrigin());
    }

    /**
     * @dev See {IERC6372-clock}. Defaults to `block.timestamp`.
     *
     * NOTE: Overriding this function to use a different time source also requires overriding {CLOCK_MODE}
     * (e.g. with {ERC6372Utils-blockNumberClockMode} for a block number clock). The default {CLOCK_MODE}
     * reverts when {clock} does not return `block.timestamp`.
     */
    function clock() public view virtual returns (uint48) {
        return Time.timestamp();
    }

    /// @inheritdoc IERC6372
    // solhint-disable-next-line func-name-mixedcase
    function CLOCK_MODE() public view virtual returns (string memory) {
        return ERC6372Utils.timestampClockMode(clock);
    }

    /**
     * @dev Returns the delay duration before a deposit request becomes claimable. Defaults to 1 hour.
     *
     * NOTE: For any given `controller`, the maturity timepoint `clock() + depositDelay(controller)` MUST
     * be non-decreasing across successive {requestDeposit} calls. Overrides that shrink the delay faster
     * than `clock()` advances will cause new requests to revert until the previous maturity is reached.
     */
    function depositDelay(address /*controller*/) public view virtual returns (uint48) {
        return 1 hours;
    }

    /// @inheritdoc ERC7540
    function _isDepositAsync() internal pure virtual override returns (bool) {
        return true;
    }

    /**
     * @dev Delegates to {ERC7540-_requestDeposit}, then pushes a new cumulative checkpoint at the maturity
     * timepoint `requestId` (see {_getDepositRequestId}).
     */
    function _requestDeposit(
        uint256 assets,
        address controller,
        address owner,
        uint256 requestId
    ) internal virtual override {
        // Transfer the assets first (see {ERC7540-_requestDeposit}), so that a reentrancy through the asset
        // observes neither the assets nor the controller's updated checkpoints.
        super._requestDeposit(assets, controller, owner, requestId);

        if (assets > 0) {
            uint256 latest = _deposits[controller].latest();
            _deposits[controller].push(requestId.toUint48(), (assets + latest).toUint208());
        }
    }

    /// @dev Deposit Requests are identified by their maturity timepoint: the current {clock} plus {depositDelay}.
    function _getDepositRequestId(address controller) internal virtual override returns (uint256) {
        return clock() + depositDelay(controller);
    }

    /// @dev Consumes `assets` from claimable deposits, returns their value in shares at the current rate (rounded down).
    function _consumeClaimableDeposit(uint256 assets, address controller) internal virtual override returns (uint256) {
        uint256 shares = _convertToShares(assets, Math.Rounding.Floor);
        _claimedDeposits[controller] += assets;
        return shares;
    }

    /**
     * @dev Consumes the assets worth `shares` at the current rate (rounded up) from claimable deposits and returns them.
     * If `shares` is all the claimable deposits are worth, consumes all of them instead.
     */
    function _consumeClaimableMint(uint256 shares, address controller) internal virtual override returns (uint256) {
        uint256 claimable = _readyDepositAt(controller, clock());
        uint256 assets =
            shares == _convertToShares(claimable, Math.Rounding.Floor)
                ? claimable
                : _convertToAssets(shares, Math.Rounding.Ceil);
        _claimedDeposits[controller] += assets;
        return assets;
    }

    /**
     * @dev Returns the assets in Pending state for a specific `requestId` (timepoint).
     * A request is pending only if its timepoint is strictly in the future.
     */
    function _pendingDepositRequest(
        uint256 requestId,
        address controller
    ) internal view virtual override returns (uint256) {
        unchecked {
            uint48 timepoint = requestId.toUint48();
            return
                timepoint > clock()
                    ? _readyDepositAt(controller, timepoint) - _readyDepositAt(controller, timepoint - 1)
                    : 0;
        }
    }

    /**
     * @dev Returns the assets in Claimable state for a specific `requestId` (timepoint).
     * A request is claimable once its timepoint has elapsed and the assets haven't been claimed yet.
     */
    function _claimableDepositRequest(
        uint256 requestId,
        address controller
    ) internal view virtual override returns (uint256) {
        unchecked {
            uint48 timepoint = requestId.toUint48();
            return
                (timepoint == 0 || timepoint > clock())
                    ? 0
                    : _readyDepositAt(controller, timepoint) - _readyDepositAt(controller, timepoint - 1);
        }
    }

    /// @dev Returns the total claimable assets across all matured timepoints for `owner`.
    function _asyncMaxDeposit(address owner) internal view virtual override returns (uint256) {
        return _readyDepositAt(owner, clock());
    }

    /// @dev Returns the share-equivalent of the total claimable assets for `owner` (rounded down).
    function _asyncMaxMint(address owner) internal view virtual override returns (uint256) {
        return _convertToShares(_readyDepositAt(owner, clock()), Math.Rounding.Floor);
    }

    /**
     * @dev Internal helper: fetch the amount that is expected to be claimable at a given timepoint, if any.
     * Any amount that has already been claimed is taken into consideration.
     */
    function _readyDepositAt(address owner, uint48 timepoint) internal view virtual returns (uint256) {
        return Math.saturatingSub(_deposits[owner].upperLookupRecent(timepoint), _claimedDeposits[owner]);
    }

    /// @dev The rate is computed at claim time, so no value is locked in Claimable requests.
    function _totalClaimableDepositAssets() internal view virtual override returns (uint256) {
        return 0;
    }

    /// @dev The rate is computed at claim time, so no value is locked in Claimable requests.
    function _totalClaimableDepositShares() internal view virtual override returns (uint256) {
        return 0;
    }
}
