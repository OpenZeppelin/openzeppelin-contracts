---
'openzeppelin-solidity': minor
---

[BREAKING] `GovernorCrosschain`: Make `relayCrosschain` payable, forwarding its value to the gateway, and return the gateway's `sendId`. The internal `_crosschainExecute` function takes an additional `uint256 value` argument and also returns the `sendId`. Overrides of `relayCrosschain` and `_crosschainExecute`, and calls to `_crosschainExecute`, must adopt the new signatures.
