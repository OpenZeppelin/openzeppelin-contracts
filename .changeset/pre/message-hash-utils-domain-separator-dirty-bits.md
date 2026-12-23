---
'openzeppelin-solidity': patch
---

`MessageHashUtils`: Fix `toDomainSeparator` producing an incorrect hash when `verifyingContract` has dirty upper bits.
