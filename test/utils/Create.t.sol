// SPDX-License-Identifier: MIT

pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {Create} from "@openzeppelin/contracts/utils/Create.sol";

contract CreateTest is Test {
    function testSymbolicGetCreate2AddressSpillage(bytes32 salt, bytes32 bytecodeHash, address deployer) public pure {
        address predicted = Create.getCreate2Address(salt, bytecodeHash, deployer);
        bytes32 spillage;
        assembly ("memory-safe") {
            spillage := and(predicted, 0xffffffffffffffffffffffff0000000000000000000000000000000000000000)
        }
        assertEq(spillage, bytes32(0));
    }

    function testSymbolicCreate2MatchesGetCreate2Address(bytes32 salt) public {
        // Minimal init code that returns empty runtime code.
        bytes memory bytecode = hex"60006000f3";
        address predicted = Create.getCreate2Address(salt, keccak256(bytecode));
        assertEq(Create.create2(0, salt, bytecode), predicted);
    }
}
