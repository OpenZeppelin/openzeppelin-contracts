// SPDX-License-Identifier: MIT

pragma solidity ^0.8.24;

// Used by the upgradeable transpilation, which inlines the `ERC7535` constructor argument into this mock.
// forge-lint: disable-next-line(unused-import)
import {IERC20} from "../../token/ERC20/IERC20.sol";
import {ERC4626} from "../../token/ERC20/extensions/ERC4626.sol";
import {ERC7535} from "../../token/ERC20/extensions/ERC7535.sol";
import {ERC4626Fees} from "../docs/ERC4626Fees.sol";
import {ERC4626FeesMock} from "./ERC4646FeesMock.sol";

abstract contract ERC7535FeesMock is ERC7535, ERC4626FeesMock {
    function previewDeposit(uint256 assets) public view virtual override(ERC4626, ERC4626Fees) returns (uint256) {
        return super.previewDeposit(assets);
    }

    function previewMint(uint256 shares) public view virtual override(ERC4626, ERC4626Fees) returns (uint256) {
        return super.previewMint(shares);
    }

    function previewWithdraw(uint256 assets) public view virtual override(ERC4626, ERC4626Fees) returns (uint256) {
        return super.previewWithdraw(assets);
    }

    function previewRedeem(uint256 shares) public view virtual override(ERC4626, ERC4626Fees) returns (uint256) {
        return super.previewRedeem(shares);
    }

    function totalAssets() public view virtual override(ERC4626, ERC7535) returns (uint256) {
        return super.totalAssets();
    }

    function deposit(
        uint256 assets,
        address receiver
    ) public payable virtual override(ERC4626, ERC7535) returns (uint256) {
        return super.deposit(assets, receiver);
    }

    function mint(
        uint256 shares,
        address receiver
    ) public payable virtual override(ERC4626, ERC7535) returns (uint256) {
        return super.mint(shares, receiver);
    }

    function _deposit(
        address caller,
        address receiver,
        uint256 assets,
        uint256 shares
    ) internal virtual override(ERC4626, ERC4626Fees) {
        super._deposit(caller, receiver, assets, shares);
    }

    function _withdraw(
        address caller,
        address receiver,
        address owner,
        uint256 assets,
        uint256 shares
    ) internal virtual override(ERC4626, ERC4626Fees) {
        super._withdraw(caller, receiver, owner, assets, shares);
    }

    function _enablePayableDeposit() internal view virtual override(ERC4626, ERC7535) returns (bool) {
        return super._enablePayableDeposit();
    }

    function _transferIn(address from, uint256 assets) internal virtual override(ERC4626, ERC7535) {
        super._transferIn(from, assets);
    }

    function _transferOut(address to, uint256 assets) internal virtual override(ERC4626, ERC7535) {
        super._transferOut(to, assets);
    }
}
