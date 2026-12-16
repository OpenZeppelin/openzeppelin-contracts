// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {TransientSlot} from "@openzeppelin/contracts/utils/TransientSlot.sol";

contract TransientSlotCollision {
    using TransientSlot for *;

    // Both occupy slot 0 of their respective layouts (transient and persistent).
    uint256 private transient _native;
    TransientSlot.TUint256 private _reserved;

    function storeAndLoad(uint256 nativeValue, uint256 reservedValue) public returns (uint256, uint256) {
        _native = nativeValue;
        _reserved.tstore(reservedValue);
        return (_native, _reserved.tload());
    }
}

contract TransientSlotTest is Test {
    using TransientSlot for *;

    TransientSlot.TAddress private _address;
    TransientSlot.TBoolean private _boolean;

    function testReservedSlotDoesNotCollideWithNativeTransient(uint256 nativeValue, uint256 reservedValue) public {
        (uint256 native, uint256 reserved) = new TransientSlotCollision().storeAndLoad(nativeValue, reservedValue);
        assertEq(native, nativeValue);
        assertEq(reserved, reservedValue);
    }

    function testTstoreDirtyAddress(bytes32 slot, address value) public {
        slot.asAddress().tstore(_dirty(value));
        assertEq(slot.asBytes32().tload(), bytes32(uint256(uint160(value))));
    }

    function testTstoreDirtyAddressReserved(address value) public {
        _address.tstore(_dirty(value));
        assertEq(_complement(_address).asBytes32().tload(), bytes32(uint256(uint160(value))));
    }

    function testTstoreDirtyBoolean(bytes32 slot, uint8 value) public {
        vm.assume(value > 1);
        slot.asBoolean().tstore(_dirty(value));
        assertEq(slot.asUint256().tload(), 1);
    }

    function testTstoreDirtyBooleanReserved(uint8 value) public {
        vm.assume(value > 1);
        _boolean.tstore(_dirty(value));
        assertEq(_complement(_boolean).asUint256().tload(), 1);
    }

    function _complement(TransientSlot.TAddress storage self) private pure returns (bytes32 slot) {
        assembly ("memory-safe") {
            slot := not(self.slot)
        }
    }

    function _complement(TransientSlot.TBoolean storage self) private pure returns (bytes32 slot) {
        assembly ("memory-safe") {
            slot := not(self.slot)
        }
    }

    function _dirty(uint8 input) private pure returns (bool output) {
        assembly ("memory-safe") {
            output := input
        }
    }

    function _dirty(address input) private pure returns (address output) {
        assembly ("memory-safe") {
            output := or(input, shl(160, not(0)))
        }
    }
}
