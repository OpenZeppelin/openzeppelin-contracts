// SPDX-License-Identifier: MIT

pragma solidity ^0.8.31;

import {Test} from "forge-std/Test.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

contract MessageHashUtilsTest is Test {
    function testToDataWithIntendedValidatorHash(address validator, bytes memory data) external pure {
        assertEq(
            MessageHashUtils.toDataWithIntendedValidatorHash(validator, data),
            MessageHashUtils.toDataWithIntendedValidatorHash(_dirty(validator), data)
        );
    }

    function testToDataWithIntendedValidatorHash(address validator, bytes32 messageHash) external pure {
        assertEq(
            MessageHashUtils.toDataWithIntendedValidatorHash(validator, messageHash),
            MessageHashUtils.toDataWithIntendedValidatorHash(_dirty(validator), messageHash)
        );

        assertEq(
            MessageHashUtils.toDataWithIntendedValidatorHash(validator, messageHash),
            MessageHashUtils.toDataWithIntendedValidatorHash(validator, abi.encodePacked(messageHash))
        );
    }

    function testToDomainSeparatorDirtyVerifyingContract(address verifyingContract) external pure {
        assertEq(
            MessageHashUtils.toDomainSeparator(0x0f, bytes32(0), bytes32(0), 1, verifyingContract, bytes32(0)),
            MessageHashUtils.toDomainSeparator(0x0f, bytes32(0), bytes32(0), 1, _dirty(verifyingContract), bytes32(0))
        );
    }

    function _dirty(address input) private pure returns (address output) {
        assembly ("memory-safe") {
            output := or(input, shl(160, not(0)))
        }
    }
}
