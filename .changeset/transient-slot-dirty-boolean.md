---
'openzeppelin-solidity': patch
---

`TransientSlot`: `tstore` now writes a `bool` value as `0` or `1`. Previously, a dirty `bool` was written as is, so the slot could hold a value other than `0` or `1`.
