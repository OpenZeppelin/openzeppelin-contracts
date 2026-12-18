---
'openzeppelin-solidity': patch
---

`TrieProof`: Return `ProofError.INVALID_PROOF` instead of reverting with `RLPInvalidEncoding` when traversal selects an empty (or otherwise non-list) inline child of a branch node.
