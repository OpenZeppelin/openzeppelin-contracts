---
'openzeppelin-solidity': patch
---

`MultiSignerERC7913` and `MultiSignerERC7913Weighted`: Require at least one signer in `_validateThreshold`, so that uninitialized multisigs are locked.
