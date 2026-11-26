// SPDX-License-Identifier: MIT

pragma solidity >0.8.999 <0.10.0;

import {ERC7540} from "../../token/ERC20/extensions/ERC7540.sol";
// Aliased because `ERC7540SyncDeposit` is shadowed by the custom error of the same name inside ERC7540.
import {ERC7540SyncDeposit as SyncDeposit} from "../../token/ERC20/extensions/ERC7540SyncDeposit.sol";
import {ERC7540SyncRedeem} from "../../token/ERC20/extensions/ERC7540SyncRedeem.sol";

abstract contract ERC7540SyncMock is SyncDeposit, ERC7540SyncRedeem {
    // Always `false` during construction (calldata is empty), but not a compile-time constant. Otherwise the
    // optimizer sees that the constructor always reverts, drops the immutable assignments, and compilation fails.
    function _isDepositAsync() internal pure override(ERC7540, SyncDeposit) returns (bool) {
        return msg.data.length == type(uint256).max;
    }
}
