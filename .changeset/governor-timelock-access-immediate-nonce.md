---
'openzeppelin-solidity': patch
---

`GovernorTimelockAccess`: Revert with `GovernorMismatchedNonce` when an operation planned without delay consumes a schedule in the `AccessManager`, preventing it from executing an operation scheduled by another proposal.
