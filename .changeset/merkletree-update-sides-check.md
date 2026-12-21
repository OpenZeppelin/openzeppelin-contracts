---
'openzeppelin-solidity': patch
---

`MerkleTree`: Revert in `update` when the proof's sibling does not match the cached side at levels where `index` is a right child under the last leaf's path, preventing a mismatched `index` from leaving a stale side node.
