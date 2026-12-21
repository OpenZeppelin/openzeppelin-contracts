// SPDX-License-Identifier: MIT
// OpenZeppelin Contracts (last updated v5.6.0) (utils/cryptography/signers/SignerEIP7702.sol)

pragma solidity ^0.8.20;

import {ECDSA} from "../ECDSA.sol";
import {AbstractSigner} from "./AbstractSigner.sol";

/**
 * @dev Implementation of {AbstractSigner} for implementation for an EOA. Useful for EIP-7702 accounts.
 *
 * WARNING: https://eips.ethereum.org/EIPS/eip-7851[EIP-7851] lets an account disable its ECDSA key by moving to an
 * ECDSA-disabled delegation (`0xef0101 || delegate`), after which the key can no longer send transactions or sign
 * EIP-7702 authorizations. Signature recovery with `ecrecover` is not affected, so this contract keeps accepting
 * signatures from the original key, for both ERC-1271 and ERC-4337 validation, unless
 * https://eips.ethereum.org/EIPS/eip-8151[EIP-8151] is also active. An account that disables its key on a chain
 * without EIP-8151 must not rely on this contract to keep the original key out.
 *
 * @custom:stateless
 */
abstract contract SignerEIP7702 is AbstractSigner {
    /**
     * @dev Validates the signature using the EOA's address (i.e. `address(this)`).
     */
    function _rawSignatureValidation(
        bytes32 hash,
        bytes calldata signature
    ) internal view virtual override returns (bool) {
        (address recovered, ECDSA.RecoverError err, ) = ECDSA.tryRecoverCalldata(hash, signature);
        return address(this) == recovered && err == ECDSA.RecoverError.NoError;
    }
}
