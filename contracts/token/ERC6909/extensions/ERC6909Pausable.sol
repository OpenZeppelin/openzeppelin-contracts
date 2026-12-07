// SPDX-License-Identifier: MIT
// OpenZeppelin Contracts (last updated v5.8.0-rc.0) (token/ERC6909/extensions/ERC6909Pausable.sol)

pragma solidity ^0.8.20;

import {Pausable} from "../../../utils/Pausable.sol";
import {ERC6909} from "../ERC6909.sol";

/**
 * @dev ERC-6909 token with pausable token transfers, minting and burning.
 *
 * Useful for scenarios such as preventing trades until the end of an evaluation
 * period, or having an emergency switch for freezing all token transfers in the
 * event of a large bug.
 *
 * IMPORTANT: This contract does not include public pause and unpause functions. In
 * addition to inheriting this contract, you must define both functions, invoking the
 * {Pausable-_pause} and {Pausable-_unpause} internal functions, with appropriate
 * access control, e.g. using {AccessControl} or {Ownable}. Not doing so will
 * make the contract pause mechanism of the contract unreachable, and thus unusable.
 */
abstract contract ERC6909Pausable is ERC6909, Pausable {
    /**
     * @dev See {ERC6909-_update}.
     *
     * Requirements:
     *
     * - the contract must not be paused.
     */
    function _update(address from, address to, uint256 id, uint256 amount) internal virtual override whenNotPaused {
        super._update(from, to, id, amount);
    }
}
