// SPDX-License-Identifier: MIT

pragma solidity ^0.8.31;

import {Test} from "forge-std/Test.sol";
import {SymTest} from "halmos-cheatcodes/SymTest.sol";
import {Arrays} from "@openzeppelin/contracts/utils/Arrays.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

contract ArraysTest is Test, SymTest {
    function testSort(uint256[] memory values) public {
        uint256[] memory expected = vm.sort(values);
        Arrays.sort(values);
        assertEq(values, expected);
    }

    function testSortReverse(uint256[] memory values) public {
        uint256[] memory expected = _reverse(vm.sort(values));
        Arrays.sort(values, _gt);
        assertEq(values, expected);
    }

    function testSortAddress(address[] memory values) public {
        uint256[] memory expected = vm.sort(_toUint256Array(values));
        Arrays.sort(values);
        assertEq(_toUint256Array(values), expected);
    }

    function testSortAddressReverse(address[] memory values) public {
        uint256[] memory expected = _reverse(vm.sort(_toUint256Array(values)));
        Arrays.sort(values, _gtAddress);
        assertEq(_toUint256Array(values), expected);
    }

    function testSortBytes32(bytes32[] memory values) public {
        uint256[] memory expected = vm.sort(_toUint256Array(values));
        Arrays.sort(values);
        assertEq(_toUint256Array(values), expected);
    }

    function testSortBytes32Reverse(bytes32[] memory values) public {
        uint256[] memory expected = _reverse(vm.sort(_toUint256Array(values)));
        Arrays.sort(values, _gtBytes32);
        assertEq(_toUint256Array(values), expected);
    }

    // The structured shapes below are the worst case for the quicksort pivot
    // (first element), and fuzz inputs are unlikely to produce them at length.
    // They mirror the cases the removed Hardhat sort suite used to cover.
    function testSortStructured() public {
        for (uint256 shape = 0; shape < 4; ++shape) {
            uint256[] memory values = _structuredValues(shape);
            uint256[] memory expected = vm.sort(_copyArray(values));
            Arrays.sort(values);
            assertEq(values, expected);

            values = _structuredValues(shape);
            Arrays.sort(values, _gt);
            assertEq(values, _reverse(expected));
        }
    }

    function testSortStructuredAddress() public {
        for (uint256 shape = 0; shape < 4; ++shape) {
            uint256[] memory base = _structuredValues(shape);
            uint256[] memory expected = vm.sort(_copyArray(base));

            address[] memory values = new address[](base.length);
            for (uint256 i = 0; i < base.length; ++i) values[i] = address(uint160(base[i]));
            Arrays.sort(values);
            assertEq(_toUint256Array(values), expected);

            for (uint256 i = 0; i < base.length; ++i) values[i] = address(uint160(base[i]));
            Arrays.sort(values, _gtAddress);
            assertEq(_toUint256Array(values), _reverse(expected));
        }
    }

    function testSortStructuredBytes32() public {
        for (uint256 shape = 0; shape < 4; ++shape) {
            uint256[] memory base = _structuredValues(shape);
            uint256[] memory expected = vm.sort(_copyArray(base));

            bytes32[] memory values = new bytes32[](base.length);
            for (uint256 i = 0; i < base.length; ++i) values[i] = bytes32(base[i]);
            Arrays.sort(values);
            assertEq(_toUint256Array(values), expected);

            for (uint256 i = 0; i < base.length; ++i) values[i] = bytes32(base[i]);
            Arrays.sort(values, _gtBytes32);
            assertEq(_toUint256Array(values), _reverse(expected));
        }
    }

    function _structuredValues(uint256 shape) internal pure returns (uint256[] memory values) {
        values = new uint256[](384);
        for (uint256 i = 0; i < values.length; ++i) {
            if (shape == 0) {
                values[i] = 42; // identical elements
            } else if (shape == 1) {
                values[i] = i + 1; // already sorted
            } else if (shape == 2) {
                values[i] = values.length - i; // reversed
            } else {
                values[i] = i == 0 ? values.length : i; // almost sorted (sorted, rotated)
            }
        }
    }

    function symbolicSort() public pure {
        uint256[] memory values = new uint256[](3);
        for (uint256 i = 0; i < 3; i++) {
            values[i] = svm.createUint256("arrayElement");
        }
        Arrays.sort(values);
        _assertSort(values);
    }

    function testSortAddressDirty(address[] memory values, uint256 seed) public pure {
        _dirty(values, seed);
        Arrays.sort(values);
        _assertSort(values);
    }

    /// Slice

    function testSliceAddressWithStartOnly(address[] memory values, uint256 start) public pure {
        address[] memory originalValues = _copyArray(values);
        address[] memory result = Arrays.slice(values, start);

        // Original buffer was not modified
        assertEq(values, originalValues);

        // Result should match originalValues over the specified slice
        uint256 expectedLength = Math.saturatingSub(values.length, start);
        _assertSliceOf(result, originalValues, start, expectedLength);
    }

    function testSliceAddress(address[] memory values, uint256 start, uint256 end) public pure {
        address[] memory originalValues = _copyArray(values);
        address[] memory result = Arrays.slice(values, start, end);

        // Original buffer was not modified
        assertEq(values, originalValues);

        // Calculate expected bounds after sanitization
        uint256 sanitizedEnd = Math.min(end, values.length);
        uint256 sanitizedStart = Math.min(start, sanitizedEnd);
        uint256 expectedLength = sanitizedEnd - sanitizedStart;
        _assertSliceOf(result, originalValues, sanitizedStart, expectedLength);
    }

    function testSliceBytes32WithStartOnly(bytes32[] memory values, uint256 start) public pure {
        bytes32[] memory originalValues = _copyArray(values);
        bytes32[] memory result = Arrays.slice(values, start);

        // Original buffer was not modified
        assertEq(values, originalValues);

        // Result should match originalValues over the specified slice
        uint256 expectedLength = Math.saturatingSub(values.length, start);
        _assertSliceOf(result, originalValues, start, expectedLength);
    }

    function testSliceBytes32(bytes32[] memory values, uint256 start, uint256 end) public pure {
        bytes32[] memory originalValues = _copyArray(values);
        bytes32[] memory result = Arrays.slice(values, start, end);

        // Original buffer was not modified
        assertEq(values, originalValues);

        // Calculate expected bounds after sanitization
        uint256 sanitizedEnd = Math.min(end, values.length);
        uint256 sanitizedStart = Math.min(start, sanitizedEnd);
        uint256 expectedLength = sanitizedEnd - sanitizedStart;
        _assertSliceOf(result, originalValues, sanitizedStart, expectedLength);
    }

    function testSliceUint256WithStartOnly(uint256[] memory values, uint256 start) public pure {
        uint256[] memory originalValues = _copyArray(values);
        uint256[] memory result = Arrays.slice(values, start);

        // Original buffer was not modified
        assertEq(values, originalValues);

        // Result should match originalValues over the specified slice
        uint256 expectedLength = Math.saturatingSub(values.length, start);
        _assertSliceOf(result, originalValues, start, expectedLength);
    }

    function testSliceUint256(uint256[] memory values, uint256 start, uint256 end) public pure {
        uint256[] memory originalValues = _copyArray(values);
        uint256[] memory result = Arrays.slice(values, start, end);

        // Original buffer was not modified
        assertEq(values, originalValues);

        // Calculate expected bounds after sanitization
        uint256 sanitizedEnd = Math.min(end, values.length);
        uint256 sanitizedStart = Math.min(start, sanitizedEnd);
        uint256 expectedLength = sanitizedEnd - sanitizedStart;
        _assertSliceOf(result, originalValues, sanitizedStart, expectedLength);
    }

    /// Splice

    function testSpliceAddressWithStartOnly(address[] memory values, uint256 start) public pure {
        address[] memory originalValues = _copyArray(values);
        address[] memory result = Arrays.splice(values, start);

        // Result should be the same object as input (modified in place)
        assertEq(result, values);

        // Result should match originalValues over the specified slice
        uint256 expectedLength = Math.saturatingSub(originalValues.length, start);
        _assertSliceOf(result, originalValues, start, expectedLength);
    }

    function testSpliceAddress(address[] memory values, uint256 start, uint256 end) public pure {
        address[] memory originalValues = _copyArray(values);
        address[] memory result = Arrays.splice(values, start, end);

        // Result should be the same object as input (modified in place)
        assertEq(result, values);

        // Calculate expected bounds after sanitization
        uint256 sanitizedEnd = Math.min(end, originalValues.length);
        uint256 sanitizedStart = Math.min(start, sanitizedEnd);
        uint256 expectedLength = sanitizedEnd - sanitizedStart;
        _assertSliceOf(result, originalValues, sanitizedStart, expectedLength);
    }

    function testSpliceBytes32WithStartOnly(bytes32[] memory values, uint256 start) public pure {
        bytes32[] memory originalValues = _copyArray(values);
        bytes32[] memory result = Arrays.splice(values, start);

        // Result should be the same object as input (modified in place)
        assertEq(result, values);

        // Result should match originalValues over the specified slice
        uint256 expectedLength = Math.saturatingSub(originalValues.length, start);
        _assertSliceOf(result, originalValues, start, expectedLength);
    }

    function testSpliceBytes32(bytes32[] memory values, uint256 start, uint256 end) public pure {
        bytes32[] memory originalValues = _copyArray(values);
        bytes32[] memory result = Arrays.splice(values, start, end);

        // Result should be the same object as input (modified in place)
        assertEq(result, values);

        // Calculate expected bounds after sanitization
        uint256 sanitizedEnd = Math.min(end, originalValues.length);
        uint256 sanitizedStart = Math.min(start, sanitizedEnd);
        uint256 expectedLength = sanitizedEnd - sanitizedStart;
        _assertSliceOf(result, originalValues, sanitizedStart, expectedLength);
    }

    function testSpliceUint256WithStartOnly(uint256[] memory values, uint256 start) public pure {
        uint256[] memory originalValues = _copyArray(values);
        uint256[] memory result = Arrays.splice(values, start);

        // Result should be the same object as input (modified in place)
        assertEq(result, values);

        // Result should match originalValues over the specified slice
        uint256 expectedLength = Math.saturatingSub(originalValues.length, start);
        _assertSliceOf(result, originalValues, start, expectedLength);
    }

    function testSpliceUint256(uint256[] memory values, uint256 start, uint256 end) public pure {
        uint256[] memory originalValues = _copyArray(values);
        uint256[] memory result = Arrays.splice(values, start, end);

        // Result should be the same object as input (modified in place)
        assertEq(result, values);

        // Calculate expected bounds after sanitization
        uint256 sanitizedEnd = Math.min(end, originalValues.length);
        uint256 sanitizedStart = Math.min(start, sanitizedEnd);
        uint256 expectedLength = sanitizedEnd - sanitizedStart;
        _assertSliceOf(result, originalValues, sanitizedStart, expectedLength);
    }

    function testReplaceAddress(address[] memory buffer, uint256 pos, address[] memory replacement) public pure {
        address[] memory originalBuffer = _copyArray(buffer);
        address[] memory originalReplacement = _copyArray(replacement);
        address[] memory result = Arrays.replace(buffer, pos, replacement);

        // Result should be the same object as input (modified in place)
        assertEq(result, buffer);

        // Buffer length should remain unchanged
        assertEq(result.length, originalBuffer.length);

        // The replacement is not modified
        assertEq(replacement, originalReplacement);

        for (uint256 i = 0; i < buffer.length; ++i) {
            if (i < pos) {
                assertEq(result[i], originalBuffer[i]);
            } else if (i < pos + replacement.length) {
                assertEq(result[i], replacement[i - pos]);
            } else {
                assertEq(result[i], originalBuffer[i]);
            }
        }
    }

    function testReplaceAddressFull(
        address[] memory buffer,
        uint256 pos,
        address[] memory replacement,
        uint256 offset,
        uint256 length
    ) public pure {
        address[] memory originalBuffer = _copyArray(buffer);
        address[] memory originalReplacement = _copyArray(replacement);
        address[] memory result = Arrays.replace(buffer, pos, replacement, offset, length);

        // Result should be the same object as input (modified in place)
        assertEq(result, buffer);

        // Buffer length should remain unchanged
        assertEq(result.length, originalBuffer.length);

        // The replacement is not modified
        assertEq(replacement, originalReplacement);

        for (uint256 i = 0; i < buffer.length; ++i) {
            if (i < pos) {
                assertEq(result[i], originalBuffer[i]);
            } else if (i < pos + Math.min(Math.saturatingSub(replacement.length, offset), length)) {
                assertEq(result[i], replacement[i - pos + offset]);
            } else {
                assertEq(result[i], originalBuffer[i]);
            }
        }
    }

    function testReplaceBytes32(bytes32[] memory buffer, uint256 pos, bytes32[] memory replacement) public pure {
        bytes32[] memory originalBuffer = _copyArray(buffer);
        bytes32[] memory originalReplacement = _copyArray(replacement);
        bytes32[] memory result = Arrays.replace(buffer, pos, replacement);

        // Result should be the same object as input (modified in place)
        assertEq(result, buffer);

        // Buffer length should remain unchanged
        assertEq(result.length, originalBuffer.length);

        // The replacement is not modified
        assertEq(replacement, originalReplacement);

        for (uint256 i = 0; i < buffer.length; ++i) {
            if (i < pos) {
                assertEq(result[i], originalBuffer[i]);
            } else if (i < pos + replacement.length) {
                assertEq(result[i], replacement[i - pos]);
            } else {
                assertEq(result[i], originalBuffer[i]);
            }
        }
    }

    function testReplaceBytes32Full(
        bytes32[] memory buffer,
        uint256 pos,
        bytes32[] memory replacement,
        uint256 offset,
        uint256 length
    ) public pure {
        bytes32[] memory originalBuffer = _copyArray(buffer);
        bytes32[] memory originalReplacement = _copyArray(replacement);
        bytes32[] memory result = Arrays.replace(buffer, pos, replacement, offset, length);

        // Result should be the same object as input (modified in place)
        assertEq(result, buffer);

        // Buffer length should remain unchanged
        assertEq(result.length, originalBuffer.length);

        // The replacement is not modified
        assertEq(replacement, originalReplacement);

        for (uint256 i = 0; i < buffer.length; ++i) {
            if (i < pos) {
                assertEq(result[i], originalBuffer[i]);
            } else if (i < pos + Math.min(Math.saturatingSub(replacement.length, offset), length)) {
                assertEq(result[i], replacement[i - pos + offset]);
            } else {
                assertEq(result[i], originalBuffer[i]);
            }
        }
    }

    function testReplaceUint256(uint256[] memory buffer, uint256 pos, uint256[] memory replacement) public pure {
        uint256[] memory originalBuffer = _copyArray(buffer);
        uint256[] memory originalReplacement = _copyArray(replacement);
        uint256[] memory result = Arrays.replace(buffer, pos, replacement);

        // Result should be the same object as input (modified in place)
        assertEq(result, buffer);

        // Buffer length should remain unchanged
        assertEq(result.length, originalBuffer.length);

        // The replacement is not modified
        assertEq(replacement, originalReplacement);

        for (uint256 i = 0; i < buffer.length; ++i) {
            if (i < pos) {
                assertEq(result[i], originalBuffer[i]);
            } else if (i < pos + replacement.length) {
                assertEq(result[i], replacement[i - pos]);
            } else {
                assertEq(result[i], originalBuffer[i]);
            }
        }
    }

    function testReplaceUint256Full(
        uint256[] memory buffer,
        uint256 pos,
        uint256[] memory replacement,
        uint256 offset,
        uint256 length
    ) public pure {
        uint256[] memory originalBuffer = _copyArray(buffer);
        uint256[] memory originalReplacement = _copyArray(replacement);
        uint256[] memory result = Arrays.replace(buffer, pos, replacement, offset, length);

        // Result should be the same object as input (modified in place)
        assertEq(result, buffer);

        // Buffer length should remain unchanged
        assertEq(result.length, originalBuffer.length);

        // The replacement is not modified
        assertEq(replacement, originalReplacement);

        for (uint256 i = 0; i < buffer.length; ++i) {
            if (i < pos) {
                assertEq(result[i], originalBuffer[i]);
            } else if (i < pos + Math.min(Math.saturatingSub(replacement.length, offset), length)) {
                assertEq(result[i], replacement[i - pos + offset]);
            } else {
                assertEq(result[i], originalBuffer[i]);
            }
        }
    }

    /// Asserts

    function _assertSort(uint256[] memory values) internal pure {
        for (uint256 i = 1; i < values.length; ++i) {
            assertLe(values[i - 1], values[i]);
        }
    }

    function _assertSort(address[] memory values) internal pure {
        for (uint256 i = 1; i < values.length; ++i) {
            assertLe(uint160(values[i - 1]), uint160(values[i]));
        }
    }

    function _assertSliceOf(
        address[] memory result,
        address[] memory original,
        uint256 offset,
        uint256 expectedLength
    ) internal pure {
        assertEq(result.length, expectedLength);
        for (uint256 i = 0; i < expectedLength; ++i) {
            assertEq(result[i], original[offset + i]);
        }
    }

    function _assertSliceOf(
        bytes32[] memory result,
        bytes32[] memory original,
        uint256 offset,
        uint256 expectedLength
    ) internal pure {
        assertEq(result.length, expectedLength);
        for (uint256 i = 0; i < expectedLength; ++i) {
            assertEq(result[i], original[offset + i]);
        }
    }

    function _assertSliceOf(
        uint256[] memory result,
        uint256[] memory original,
        uint256 offset,
        uint256 expectedLength
    ) internal pure {
        assertEq(result.length, expectedLength);
        for (uint256 i = 0; i < expectedLength; ++i) {
            assertEq(result[i], original[offset + i]);
        }
    }

    /// Helpers

    /// @dev Sets the unused upper 96 bits of each entry to a (per-entry) non-zero value.
    function _dirty(address[] memory values, uint256 seed) internal pure {
        for (uint256 i = 0; i < values.length; ++i) {
            uint256 mask = uint256(keccak256(abi.encode(seed, i))) << 160;
            assembly ("memory-safe") {
                let ptr := add(add(values, 0x20), mul(i, 0x20))
                mstore(ptr, or(mload(ptr), mask))
            }
        }
    }

    function _gt(uint256 a, uint256 b) internal pure returns (bool) {
        return a > b;
    }

    function _gtAddress(address a, address b) internal pure returns (bool) {
        return uint160(a) > uint160(b);
    }

    function _gtBytes32(bytes32 a, bytes32 b) internal pure returns (bool) {
        return uint256(a) > uint256(b);
    }

    function _reverse(uint256[] memory values) internal pure returns (uint256[] memory) {
        uint256[] memory reversed = new uint256[](values.length);
        for (uint256 i = 0; i < values.length; ++i) {
            reversed[i] = values[values.length - 1 - i];
        }
        return reversed;
    }

    function _toUint256Array(address[] memory values) internal pure returns (uint256[] memory) {
        uint256[] memory casted = new uint256[](values.length);
        for (uint256 i = 0; i < values.length; ++i) casted[i] = uint160(values[i]);
        return casted;
    }

    function _toUint256Array(bytes32[] memory values) internal pure returns (uint256[] memory) {
        uint256[] memory casted = new uint256[](values.length);
        for (uint256 i = 0; i < values.length; ++i) casted[i] = uint256(values[i]);
        return casted;
    }

    function _copyArray(uint256[] memory values) internal pure returns (uint256[] memory) {
        uint256[] memory copy = new uint256[](values.length);
        for (uint256 i = 0; i < values.length; ++i) copy[i] = values[i];
        return copy;
    }

    function _copyArray(bytes32[] memory values) internal pure returns (bytes32[] memory) {
        bytes32[] memory copy = new bytes32[](values.length);
        for (uint256 i = 0; i < values.length; ++i) copy[i] = values[i];
        return copy;
    }

    function _copyArray(address[] memory values) internal pure returns (address[] memory) {
        address[] memory copy = new address[](values.length);
        for (uint256 i = 0; i < values.length; ++i) copy[i] = values[i];
        return copy;
    }
}
