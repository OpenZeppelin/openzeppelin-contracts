// SPDX-License-Identifier: MIT
// OpenZeppelin Contracts (last updated v5.8.0-rc.0) (utils/IPausable.sol)

pragma solidity >=0.4.16;

/**
 * @dev Interface of the {Pausable} emergency stop mechanism.
 */
interface IPausable {
    /**
     * @dev Emitted when the pause is triggered by `account`.
     */
    event Paused(address account);

    /**
     * @dev Emitted when the pause is lifted by `account`.
     */
    event Unpaused(address account);

    /**
     * @dev Returns true if the contract is paused, and false otherwise.
     */
    function paused() external view returns (bool);
}
