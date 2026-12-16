---
'openzeppelin-solidity': patch
---

`ERC165Checker`: Fix `supportsInterface`, `supportsERC165InterfaceUnchecked` and related functions returning `false` when `interfaceId` has dirty lower bits.
