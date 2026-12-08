// SPDX-License-Identifier: MIT
// OpenZeppelin Contracts (last updated v5.8.0) (finance/VestingWalletRevocable.sol)

pragma solidity ^0.8.31;

import {IERC20} from "../token/ERC20/IERC20.sol";
import {SafeERC20} from "../token/ERC20/utils/SafeERC20.sol";
import {Address} from "../utils/Address.sol";
import {VestingWallet} from "./VestingWallet.sol";

/**
 * @dev Extension of {VestingWallet} that allows the owner to revoke the vesting schedule, returning the unvested
 * assets to the owner while the vested assets remain claimable by the beneficiary.
 *
 * Revocation is useful when the vesting agreement falls apart (for example, when the beneficiary leaves the
 * organization before the vesting completes). Once the wallet is revoked, the vesting schedule is frozen at the
 * revocation time: no further assets vest, and the revocation cannot be undone.
 *
 * NOTE: As in {VestingWallet}, the owner of this contract is the beneficiary. Revoking therefore returns the
 * unvested assets to the beneficiary's address (the owner), and the vested assets remain releasable to the same
 * address. The revocation only stops the schedule from vesting further assets; it does not redirect the unvested
 * assets to a different address. Deployers that need the unvested assets to go to a separate treasury should
 * transfer ownership of the wallet to that treasury before revoking.
 *
 * NOTE: The amount returned on revocation is the contract balance minus the currently releasable amount. This
 * matters when assets were already released before revocation: the releasable amount already accounts for what
 * was released, so using the vested amount instead would under-return the unvested assets.
 *
 * NOTE: Assets transferred to the wallet after revocation follow the frozen schedule, as if they had been
 * locked from the beginning: the fraction of them corresponding to the revocation time is releasable, and the
 * remaining (unvested) fraction would otherwise stay locked in the contract, since no more assets vest after
 * revocation. To avoid locking those assets, {revoke} can be called again for an asset that was already
 * revoked: the additional call returns the unvested part of the assets received since the revocation (and
 * reverts if there is nothing to return). This applies to both native currency and tokens, which is
 * important because token transfers to the wallet cannot be prevented.
 *
 * _Available since v5.8._
 */
abstract contract VestingWalletRevocable is VestingWallet {
    /// @dev The vesting schedule has already been revoked.
    error VestingWalletAlreadyRevoked();

    /// @dev Emitted when the vesting schedule is revoked.
    event VestingRevoked(uint64 revokedAt);

    /// @dev Emitted when unvested native currency is returned on revocation.
    event EtherRevoked(uint256 amount);

    /// @dev Emitted when unvested tokens are returned on revocation.
    event ERC20Revoked(address indexed token, uint256 amount);

    uint64 private _revokedAt;
    bool private _ethRevoked;
    mapping(address token => bool) private _erc20Revoked;
    uint256 private _returned;
    mapping(address token => uint256) private _erc20Returned;

    /**
     * @dev Getter for the revocation timestamp, or 0 if the wallet has not been revoked.
     */
    function revokedAt() public view virtual returns (uint256) {
        return _revokedAt;
    }

    /**
     * @dev Whether the vesting schedule has been revoked.
     */
    function isRevoked() public view virtual returns (bool) {
        return _revokedAt != 0;
    }

    /**
     * @dev Amount of native currency returned on revocation.
     */
    function returned() public view virtual returns (uint256) {
        return _returned;
    }

    /**
     * @dev Amount of `token` tokens returned on revocation.
     */
    function returned(address token) public view virtual returns (uint256) {
        return _erc20Returned[token];
    }

    /**
     * @dev Revoke the vesting schedule and return the unvested native currency to the owner. The vested native
     * currency remains releasable through {release}.
     *
     * If the native currency was already revoked, this call returns the unvested part of any native currency
     * received after the revocation instead, and reverts if there is nothing to return.
     *
     * Emits a {VestingRevoked} event the first time any asset is revoked, and an {EtherRevoked} event.
     */
    function revoke() public virtual onlyOwner {
        uint256 amount = address(this).balance - releasable();
        if (_ethRevoked) {
            if (amount == 0) {
                revert VestingWalletAlreadyRevoked();
            }
        } else {
            _revoke();
            _ethRevoked = true;
        }

        _returned += amount;
        emit EtherRevoked(amount);
        Address.sendValue(payable(owner()), amount);
    }

    /**
     * @dev Revoke the vesting schedule and return the unvested `token` tokens to the owner. The vested tokens
     * remain releasable through {release-address}.
     *
     * If `token` was already revoked, this call returns the unvested part of any `token` received after the
     * revocation instead, and reverts if there is nothing to return.
     *
     * Emits a {VestingRevoked} event the first time any asset is revoked, and an {ERC20Revoked} event.
     */
    function revoke(address token) public virtual onlyOwner {
        uint256 amount = IERC20(token).balanceOf(address(this)) - releasable(token);
        if (_erc20Revoked[token]) {
            if (amount == 0) {
                revert VestingWalletAlreadyRevoked();
            }
        } else {
            _revoke();
            _erc20Revoked[token] = true;
        }

        _erc20Returned[token] += amount;
        emit ERC20Revoked(token, amount);
        SafeERC20.safeTransfer(IERC20(token), owner(), amount);
    }

    /**
     * @dev Calculates the amount of ether that has already vested. The total allocation accounts for the assets
     * returned on revocation, so revoking does not reduce the vested amount.
     */
    function vestedAmount(uint64 timestamp) public view virtual override returns (uint256) {
        return _vestingSchedule(address(this).balance + released() + _returned, timestamp);
    }

    /**
     * @dev Calculates the amount of tokens that has already vested. The total allocation accounts for the tokens
     * returned on revocation, so revoking does not reduce the vested amount.
     */
    function vestedAmount(address token, uint64 timestamp) public view virtual override returns (uint256) {
        return
            _vestingSchedule(
                IERC20(token).balanceOf(address(this)) + released(token) + _erc20Returned[token],
                timestamp
            );
    }

    /**
     * @dev Virtual implementation of the vesting formula. Once the wallet is revoked, the schedule is frozen at
     * the revocation time: timestamps after the revocation are treated as the revocation time itself.
     */
    function _vestingSchedule(
        uint256 totalAllocation,
        uint64 timestamp
    ) internal view virtual override returns (uint256) {
        uint64 revokedAt = _revokedAt;
        if (revokedAt != 0 && timestamp > revokedAt) {
            timestamp = revokedAt;
        }
        return super._vestingSchedule(totalAllocation, timestamp);
    }

    /**
     * @dev Marks the vesting schedule as revoked at the current {clock} time. Does nothing if the wallet was
     * already revoked (for example, when revoking a second asset after the first one).
     */
    function _revoke() internal virtual {
        if (_revokedAt == 0) {
            _revokedAt = uint64(clock());
            emit VestingRevoked(_revokedAt);
        }
    }
}
