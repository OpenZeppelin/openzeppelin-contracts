// SPDX-License-Identifier: MIT
// This file was procedurally generated from scripts/generate/templates/Structs.storage.sol.eta.

pragma solidity ^0.8.31;

import {BitMaps} from "../utils/structs/BitMaps.sol";
import {Checkpoints} from "../utils/structs/Checkpoints.sol";
import {CircularBuffer} from "../utils/structs/CircularBuffer.sol";
import {DoubleEndedQueue} from "../utils/structs/DoubleEndedQueue.sol";
import {EnumerableMap} from "../utils/structs/EnumerableMap.sol";
import {EnumerableSet} from "../utils/structs/EnumerableSet.sol";
import {Heap} from "../utils/structs/Heap.sol";
import {MerkleTree} from "../utils/structs/MerkleTree.sol";
import {RateLimiter} from "../utils/RateLimiter.sol";
import {TransientSlot} from "../utils/TransientSlot.sol";

/*
 * These contracts store one of each struct that a library defines for use in storage. Libraries have no storage
 * layout of their own, so a change to the layout of these structs would otherwise only be caught through a contract
 * of the library that uses them, and many are used by none. Unlike the other mocks, files ending in `.storage.sol`
 * are included in the storage layout check (`scripts/checks/extract-layout.js`).
 */

contract BitMapsStorageLayout {
    BitMaps.BitMap private _bitMap;
}

contract CheckpointsStorageLayout {
    Checkpoints.Trace256 private _trace256;
    Checkpoints.Trace224 private _trace224;
    Checkpoints.Trace208 private _trace208;
    Checkpoints.Trace160 private _trace160;
}

contract CircularBufferStorageLayout {
    CircularBuffer.Bytes32CircularBuffer private _bytes32CircularBuffer;
}

contract DoubleEndedQueueStorageLayout {
    DoubleEndedQueue.Bytes32Deque private _bytes32Deque;
}

contract EnumerableMapStorageLayout {
    EnumerableMap.UintToUintMap private _uintToUintMap;
    EnumerableMap.UintToAddressMap private _uintToAddressMap;
    EnumerableMap.UintToBytes32Map private _uintToBytes32Map;
    EnumerableMap.AddressToUintMap private _addressToUintMap;
    EnumerableMap.AddressToAddressMap private _addressToAddressMap;
    EnumerableMap.AddressToBytes32Map private _addressToBytes32Map;
    EnumerableMap.Bytes32ToUintMap private _bytes32ToUintMap;
    EnumerableMap.Bytes32ToAddressMap private _bytes32ToAddressMap;
    EnumerableMap.Bytes32ToBytes32Map private _bytes32ToBytes32Map;
    EnumerableMap.Bytes4ToAddressMap private _bytes4ToAddressMap;
    EnumerableMap.BytesToBytesMap private _bytesToBytesMap;
}

contract EnumerableSetStorageLayout {
    EnumerableSet.Bytes32Set private _bytes32Set;
    EnumerableSet.Bytes4Set private _bytes4Set;
    EnumerableSet.AddressSet private _addressSet;
    EnumerableSet.UintSet private _uintSet;
    EnumerableSet.StringSet private _stringSet;
    EnumerableSet.BytesSet private _bytesSet;
}

contract HeapStorageLayout {
    Heap.Uint256Heap private _uint256Heap;
}

contract MerkleTreeStorageLayout {
    MerkleTree.Bytes32PushTree private _bytes32PushTree;
}

contract RateLimiterStorageLayout {
    RateLimiter.RefillingBucket private _refillingBucket;
    RateLimiter.SlidingWindow private _slidingWindow;
}

contract TransientSlotStorageLayout {
    TransientSlot.TAddress private _tAddress;
    TransientSlot.TBoolean private _tBoolean;
    TransientSlot.TBytes32 private _tBytes32;
    TransientSlot.TUint256 private _tUint256;
    TransientSlot.TInt256 private _tInt256;
}
