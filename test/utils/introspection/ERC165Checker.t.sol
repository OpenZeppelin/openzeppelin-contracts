// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {ERC165Checker} from "@openzeppelin/contracts/utils/introspection/ERC165Checker.sol";
import {ERC165InterfacesSupported} from "@openzeppelin/contracts/mocks/ERC165Mock.sol";

contract ERC165CheckerTest is Test {
    function testSupportsInterfaceDirtyInterfaceId(bytes4 interfaceId) external {
        vm.assume(interfaceId != 0xffffffff);

        bytes4[] memory interfaceIds = new bytes4[](1);
        interfaceIds[0] = interfaceId;
        address account = address(new ERC165InterfacesSupported(interfaceIds));

        assertTrue(ERC165Checker.supportsInterface(account, _dirty(interfaceId)));
    }

    function _dirty(bytes4 input) private pure returns (bytes4 output) {
        assembly ("memory-safe") {
            output := or(input, shr(32, not(0)))
        }
    }
}
