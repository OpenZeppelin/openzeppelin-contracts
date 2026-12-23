// SPDX-License-Identifier: MIT
// OpenZeppelin Contracts (last updated v5.7.0) (crosschain/CrosschainLinked.sol)

pragma solidity ^0.8.31;

import {IERC7786GatewaySource} from "../interfaces/IERC7786.sol";
import {Bytes} from "../utils/Bytes.sol";
import {InteroperableAddress} from "../utils/draft-InteroperableAddress.sol";
import {ERC7786Recipient} from "./ERC7786Recipient.sol";

/**
 * @dev Core bridging mechanism.
 *
 * This contract contains the logic to register and send messages to counterparts on remote chains using ERC-7786
 * gateways. It ensure received messages originate from a counterpart. This is the base of token bridges such as
 * {BridgeFungible}.
 *
 * Contracts that inherit from this contract can use the internal {_sendMessageToCounterpart} to send messages to their
 * counterpart on a foreign chain. They must override the {_processMessage} function to handle messages that have
 * been verified.
 */
abstract contract CrosschainLinked is ERC7786Recipient {
    using Bytes for bytes;
    using InteroperableAddress for bytes;

    struct Link {
        address gateway;
        bytes counterpart; // Full InteroperableAddress (chain ref + address)
    }
    mapping(bytes chain => Link) private _links;

    /**
     * @dev Emitted when a new link is registered.
     *
     * Note: the `counterpart` argument is a full InteroperableAddress (chain ref + address).
     */
    event LinkRegistered(address gateway, bytes counterpart);

    /**
     * @dev Reverted when trying to register a link for a chain that is already registered.
     *
     * Note: the `chain` argument is a "chain-only" InteroperableAddress (empty address).
     */
    error LinkAlreadyRegistered(bytes chain);

    constructor(Link[] memory links) {
        for (uint256 i = 0; i < links.length; ++i) {
            _setLink(links[i].gateway, links[i].counterpart, false);
        }
    }

    /**
     * @dev Returns the ERC-7786 gateway used for sending and receiving cross-chain messages to a given chain.
     *
     * Note: The `chain` parameter is a "chain-only" InteroperableAddress (empty address) and the `counterpart` returns
     * the full InteroperableAddress (chain ref + address) that is on `chain`.
     */
    function getLink(bytes memory chain) public view virtual returns (address gateway, bytes memory counterpart) {
        Link storage self = _links[chain];
        return (self.gateway, self.counterpart);
    }

    /**
     * @dev Internal setter to change the ERC-7786 gateway and counterpart for a given chain. Called at construction.
     *
     * Note: The `counterpart` parameter is the full InteroperableAddress (chain ref + address).
     *
     * IMPORTANT: `counterpart` must be byte-for-byte identical to the sender reported by `gateway` for the counterpart
     * (typically `InteroperableAddress.formatEvmV1(chainid, addr)` for EVM chains). Encodings that decode to the same
     * chain and address but differ in bytes (e.g. a chain reference with leading zeros, or trailing bytes) are
     * accepted but never match incoming messages, which are then rejected.
     */
    function _setLink(address gateway, bytes memory counterpart, bool allowOverride) internal virtual {
        // Sanity check, this should revert if gateway is not an ERC-7786 implementation. Note that since
        // supportsAttribute returns data, an EOA would fail that test (nothing returned).
        IERC7786GatewaySource(gateway).supportsAttribute(bytes4(0));

        (bytes2 chainType, bytes memory chainReference, bytes memory addr) = counterpart.parseV1();
        require(
            InteroperableAddress.isValidAddressLength(chainType, addr),
            InteroperableAddress.InteroperableAddressParsingError(counterpart)
        );

        bytes memory chain = InteroperableAddress.formatV1(chainType, chainReference, hex"");
        if (allowOverride || _links[chain].gateway == address(0)) {
            _links[chain] = Link(gateway, counterpart);
            emit LinkRegistered(gateway, counterpart);
        } else {
            revert LinkAlreadyRegistered(chain);
        }
    }

    /**
     * @dev Internal messaging function
     *
     * Note: The `chain` parameter is a "chain-only" InteroperableAddress (empty address).
     */
    function _sendMessageToCounterpart(
        bytes memory chain,
        bytes memory payload,
        bytes[] memory attributes
    ) internal virtual returns (bytes32) {
        (address gateway, bytes memory counterpart) = getLink(chain);
        return IERC7786GatewaySource(gateway).sendMessage(counterpart, payload, attributes);
    }

    /**
     * @dev Variant of {_isValidReceiver-bytes2-bytes-bytes-} that takes a full InteroperableAddress (chain ref +
     * address). Returns `false` if `receiver` cannot be parsed.
     *
     * NOTE: This function is not virtual, {_isValidReceiver-bytes2-bytes-bytes-} should be overridden instead.
     */
    function _isValidReceiver(bytes memory receiver) internal view returns (bool) {
        (bool success, bytes2 chainType, bytes memory chainReference, bytes memory addr) = receiver.tryParseV1();
        return success && _isValidReceiver(chainType, chainReference, addr);
    }

    /**
     * @dev Returns whether `addr` is a valid receiver on the chain identified by `chainType` and `chainReference`. By
     * default, this rejects addresses that are empty or have an invalid length, as well as the zero address on EVM
     * chains. The chain reference is not used by default, but is available to overrides.
     */
    function _isValidReceiver(
        bytes2 chainType,
        bytes memory /* chainReference */,
        bytes memory addr
    ) internal view virtual returns (bool) {
        return
            InteroperableAddress.isValidAddressLength(chainType, addr) &&
            (chainType != 0x0000 || bytes20(addr) != bytes20(0));
    }

    /// @inheritdoc ERC7786Recipient
    function _isAuthorizedGateway(
        address instance,
        bytes calldata sender
    ) internal view virtual override returns (bool) {
        (address gateway, bytes memory router) = getLink(_extractChain(sender));
        return instance == gateway && sender.equal(router);
    }

    function _extractChain(bytes calldata self) private pure returns (bytes memory) {
        (bytes2 chainType, bytes calldata chainReference, ) = self.parseV1Calldata();
        return InteroperableAddress.formatV1(chainType, chainReference, hex"");
    }
}
