// SPDX-License-Identifier: MIT

pragma solidity ^0.8.31;

import {Test} from "forge-std/Test.sol";
import {MultiSignerERC7913} from "@openzeppelin/contracts/utils/cryptography/signers/MultiSignerERC7913.sol";

contract MultiSignerERC7913Mock is MultiSignerERC7913 {
    constructor(bytes[] memory signers_, uint64 threshold_) MultiSignerERC7913(signers_, threshold_) {}

    function validate(bytes32 hash, bytes calldata signature) external view returns (bool) {
        return _rawSignatureValidation(hash, signature);
    }

    function validateWithTrailing(
        bytes32 hash,
        bytes calldata signature,
        bytes calldata /* trailing */
    ) external view returns (bool) {
        return _rawSignatureValidation(hash, signature);
    }
}

contract MultiSignerERC7913Test is Test {
    MultiSignerERC7913Mock private _multisig;
    uint256 private _signerKey = 0xA11CE;
    address private _signerAddr;

    function setUp() public {
        _signerAddr = vm.addr(_signerKey);
        bytes[] memory signers = new bytes[](1);
        signers[0] = abi.encodePacked(_signerAddr);
        _multisig = new MultiSignerERC7913Mock(signers, 1);
    }

    function testValidSignature() public view {
        bytes32 hash = keccak256("hello");
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(_signerKey, hash);
        bytes[] memory signers = new bytes[](1);
        signers[0] = abi.encodePacked(_signerAddr);
        bytes[] memory signatures = new bytes[](1);
        signatures[0] = abi.encodePacked(r, s, v);

        assertTrue(_multisig.validate(hash, abi.encode(signers, signatures)));
    }

    function testMalformedSignerElementOffsetReturnsFalse() public view {
        bytes32 hash = keccak256("hello");
        // signersOffset = 0x40, signaturesOffset = 0x80
        // signers: length = 1, signers[0] offset = 0x1000 (out of bounds)
        // signatures: length = 0
        bytes memory malformed = abi.encodePacked(
            uint256(0x40),
            uint256(0x80),
            uint256(1),
            uint256(0x1000),
            uint256(0)
        );

        assertFalse(_multisig.validate(hash, malformed));
    }

    function testMalformedSignerElementLengthReturnsFalse() public view {
        bytes32 hash = keccak256("hello");
        // signersOffset = 0x40, signaturesOffset = 0xa0
        // signers: length = 1, signers[0] offset = 0x20, signers[0] length = 0x1000 (out of bounds)
        // signatures: length = 0
        bytes memory malformed = abi.encodePacked(
            uint256(0x40),
            uint256(0xa0),
            uint256(1),
            uint256(0x20),
            uint256(0x1000),
            uint256(0)
        );

        assertFalse(_multisig.validate(hash, malformed));
    }

    function testMalformedSignatureElementOffsetReturnsFalse() public view {
        bytes32 hash = keccak256("hello");
        // Valid signer in signers[0], but signatures[0] has out-of-bounds offset
        // signersOffset = 0x40
        // signers: length = 1 (at 0x40), offset[0] = 0x20 (at 0x60 -> points to 0x80),
        //          len = 20 (at 0x80), addr (at 0xa0, 32 bytes)
        // signaturesOffset = 0xc0
        // signatures: length = 1 (at 0xc0), offset[0] = 0x1000 (at 0xe0, out of bounds)
        bytes memory malformed = abi.encodePacked(
            uint256(0x40),
            uint256(0xc0),
            uint256(1),
            uint256(0x20),
            uint256(20),
            bytes32(bytes20(_signerAddr)),
            uint256(1),
            uint256(0x1000)
        );

        assertFalse(_multisig.validate(hash, malformed));
    }

    function testMalformedSignatureElementLengthReturnsFalse() public view {
        bytes32 hash = keccak256("hello");
        // Valid signer in signers[0], but signatures[0] has out-of-bounds length
        bytes memory malformed = abi.encodePacked(
            uint256(0x40),
            uint256(0xc0),
            uint256(1),
            uint256(0x20),
            uint256(20),
            bytes32(bytes20(_signerAddr)),
            uint256(1),
            uint256(0x20),
            uint256(0x1000)
        );

        assertFalse(_multisig.validate(hash, malformed));
    }

    function testTrailingCalldataIsolation() public view {
        bytes32 hash = keccak256("hello");
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(_signerKey, hash);
        bytes memory sig0 = abi.encodePacked(r, s, v);

        // Put valid signer + sig in trailing calldata, and point signers[0] offset past `malformed`
        bytes memory malformed = abi.encodePacked(
            uint256(0x40),
            uint256(0x80),
            uint256(1),
            uint256(0xc0), // points past `malformed` to signer element in `trailing`
            uint256(1),
            uint256(0xc0) // points past `malformed` to signature element in `trailing`
        );
        bytes memory trailing = abi.encode(abi.encodePacked(_signerAddr), sig0);

        assertFalse(_multisig.validateWithTrailing(hash, malformed, trailing));
    }

    function testFuzzArbitraryBytesNeverReverts(
        bytes32 hash,
        bytes calldata signature,
        bytes calldata trailing
    ) public view {
        assertFalse(_multisig.validateWithTrailing(hash, signature, trailing));
    }
}
