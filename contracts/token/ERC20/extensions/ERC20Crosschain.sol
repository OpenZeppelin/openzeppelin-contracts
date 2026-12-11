// SPDX-License-Identifier: MIT
// OpenZeppelin Contracts (last updated v5.6.0) (token/ERC20/extensions/ERC20Crosschain.sol)

pragma solidity ^0.8.31;

import {BridgeFungible} from "../../../crosschain/bridges/abstract/BridgeFungible.sol";
import {ERC20} from "../ERC20.sol";

/**
 * @dev Extension of {ERC20} that makes it natively cross-chain using the ERC-7786 based {BridgeFungible}.
 *
 * This extension makes the token compatible with counterparts on other chains, which can be:
 * * {ERC20Crosschain} instances,
 * * {ERC20} instances that are bridged using {BridgeERC20},
 * * {ERC20Bridgeable} instances that are bridged using {BridgeERC7802}.
 *
 * It is mostly equivalent to inheriting from both {ERC20Bridgeable} and {BridgeERC7802}, and configuring them such
 * that:
 * * `token` (on the {BridgeERC7802} side) is `address(this)`,
 * * `_checkTokenBridge` (on the {ERC20Bridgeable} side) is implemented such that it only accepts self-calls.
 *
 * WARNING: Tokens sent to another chain are burned on this chain, and tokens received from another chain are minted.
 * As a consequence, {totalSupply} only tracks the tokens that currently exist on this chain; tokens that live on
 * other chains are not part of it. This breaks the accounting of vaults that derive an exchange rate from the
 * assets they hold relative to the total supply of their shares, such as {ERC4626} and {ERC7540} vaults: moving shares
 * out of the vault's chain would decrease the supply without changing the assets, and inflate the exchange rate.
 * Such vaults should not use this extension for their shares, and should instead rely on an "escrow" bridge (such as
 * {BridgeERC20}) that locks shares on the home chain, so that the total supply on the home chain reflects all the
 * shares in existence.
 */
// slither-disable-next-line locked-ether
abstract contract ERC20Crosschain is ERC20, BridgeFungible {
    /// @dev Variant of {crosschainTransfer} that allows an authorized account (using ERC20 allowance) to operate on `from`'s assets.
    function crosschainTransferFrom(address from, bytes memory to, uint256 amount) public virtual returns (bytes32) {
        _spendAllowance(from, _msgSender(), amount);
        return _crosschainTransfer(from, to, amount);
    }

    /// @dev "Locking" tokens is achieved through burning
    function _onSend(address from, uint256 amount) internal virtual override {
        _burn(from, amount);
    }

    /// @dev "Unlocking" tokens is achieved through minting
    function _onReceive(address to, uint256 amount) internal virtual override {
        _mint(to, amount);
    }
}
