---
'openzeppelin-solidity': patch
---

`TransientSlot`: `tstore` now clears the upper 96 bits of an `address` value before writing it. Previously, an address with dirty upper bits was written as is, so the slot held a different word than a clean `address` would.
