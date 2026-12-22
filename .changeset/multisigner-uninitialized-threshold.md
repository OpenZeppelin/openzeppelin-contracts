---
'openzeppelin-solidity': patch
---

`MultiSignerERC7913` and `MultiSignerERC7913Weighted`: Require at least one signer in `_validateThreshold`, so that signatures are rejected when the threshold is 0 (i.e. signers and threshold were never initialized).
