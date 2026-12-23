---
'openzeppelin-solidity': patch
---

`AccountERC7579`: Return `0xffffffff` from `isValidSignature` instead of reverting when the validator module returns a malformed response.
