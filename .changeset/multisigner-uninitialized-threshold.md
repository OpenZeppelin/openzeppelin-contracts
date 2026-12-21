---
'openzeppelin-solidity': patch
---

`MultiSignerERC7913`: Reject all signatures in `_rawSignatureValidation` when the threshold is 0 (i.e. signers and threshold were never initialized).
