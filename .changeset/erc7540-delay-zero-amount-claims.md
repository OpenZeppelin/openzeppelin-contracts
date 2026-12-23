---
'openzeppelin-solidity': patch
---

`ERC7540DelayDeposit`, `ERC7540DelayRedeem`: Leave the claimable request untouched on zero-amount `mint` and `withdraw` claims.
