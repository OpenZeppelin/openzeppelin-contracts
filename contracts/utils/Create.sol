// SPDX-License-Identifier: MIT
// OpenZeppelin Contracts (last updated v5.5.0) (utils/Create2.sol)

pragma solidity ^0.8.20;

import {Errors} from "./Errors.sol";
import {LowLevelCall} from "./LowLevelCall.sol";

/**
 * @dev Helpers for deploying contracts from bytecode using the `CREATE` and
 * https://eips.ethereum.org/EIPS/eip-1014[`CREATE2`] EVM opcodes.
 */
library Create {
    /**
     * @dev There's no code to deploy.
     */
    error CreateEmptyBytecode();

    /**
     * @dev Deploys a contract using `CREATE` and returns its address.
     *
     * The bytecode for a contract can be obtained with `type(ContractName).creationCode`
     * followed by the ABI-encoded constructor arguments, if any.
     *
     * Requirements:
     *
     * - `bytecode` must not be empty.
     * - The factory must have a balance of at least `amount`.
     * - If `amount` is non-zero, the constructor must be `payable`.
     */
    function create(uint256 amount, bytes memory bytecode) internal returns (address addr) {
        _checkDeploymentInputs(amount, bytecode);
        assembly ("memory-safe") {
            addr := create(amount, add(bytecode, 0x20), mload(bytecode))
        }
        _checkDeploymentResult(addr);
    }

    /**
     * @dev Same as {create}, but uses `CREATE2` and a `salt` to determine the
     * deployment address in advance via {getCreate2Address}.
     *
     * Deploying the same `bytecode` with the same `salt` twice from the same
     * factory reverts if the address is already in use.
     */
    function create2(uint256 amount, bytes32 salt, bytes memory bytecode) internal returns (address addr) {
        _checkDeploymentInputs(amount, bytecode);
        assembly ("memory-safe") {
            addr := create2(amount, add(bytecode, 0x20), mload(bytecode), salt)
        }
        _checkDeploymentResult(addr);
    }

    /**
     * @dev Returns the address where a contract will be stored if deployed via {create2}. Any change in the
     * `bytecodeHash` or `salt` will result in a new destination address.
     */
    function getCreate2Address(bytes32 salt, bytes32 bytecodeHash) internal view returns (address) {
        return getCreate2Address(salt, bytecodeHash, address(this));
    }

    /**
     * @dev Returns the address where a contract will be stored if deployed via {create2} from a contract located at
     * `deployer`. If `deployer` is this contract's address, returns the same value as {getCreate2Address}.
     */
    function getCreate2Address(
        bytes32 salt,
        bytes32 bytecodeHash,
        address deployer
    ) internal pure returns (address addr) {
        assembly ("memory-safe") {
            let ptr := mload(0x40) // Get free memory pointer

            // |                     | ↓ ptr ...  ↓ ptr + 0x0B (start) ...  ↓ ptr + 0x20 ...  ↓ ptr + 0x40 ...   |
            // |---------------------|---------------------------------------------------------------------------|
            // | bytecodeHash        |                                                        CCCCCCCCCCCCC...CC |
            // | salt                |                                      BBBBBBBBBBBBB...BB                   |
            // | deployer            | 000000...0000AAAAAAAAAAAAAAAAAAA...AA                                     |
            // | 0xFF                |            FF                                                             |
            // |---------------------|---------------------------------------------------------------------------|
            // | memory              | 000000...00FFAAAAAAAAAAAAAAAAAAA...AABBBBBBBBBBBBB...BBCCCCCCCCCCCCC...CC |
            // | keccak(start, 0x55) |            ↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑↑ |

            mstore(add(ptr, 0x40), bytecodeHash)
            mstore(add(ptr, 0x20), salt)
            mstore(ptr, deployer) // Right-aligned with 12 preceding garbage bytes
            let start := add(ptr, 0x0b) // The hashed data starts at the final garbage byte which we will set to 0xff
            mstore8(start, 0xff)
            addr := and(keccak256(start, 0x55), 0xffffffffffffffffffffffffffffffffffffffff)
        }
    }

    /// @dev Checks the factory balance and bytecode before deployment.
    function _checkDeploymentInputs(uint256 amount, bytes memory bytecode) private view {
        if (address(this).balance < amount) {
            revert Errors.InsufficientBalance(address(this).balance, amount);
        }
        if (bytecode.length == 0) {
            revert CreateEmptyBytecode();
        }
    }

    /// @dev Bubbles up constructor errors when revert data is available.
    function _checkDeploymentResult(address addr) private pure {
        if (addr == address(0)) {
            if (LowLevelCall.returnDataSize() == 0) {
                revert Errors.FailedDeployment();
            } else {
                LowLevelCall.bubbleRevert();
            }
        }
    }
}
