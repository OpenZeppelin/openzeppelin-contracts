---
'openzeppelin-solidity': patch
---

`RLP`: Fix `encode(address)` producing a corrupted prefix when the input has dirty upper bits.
