---
'openzeppelin-solidity': major
---

`Governor` and `TimelockController`: Inherit `ERC721Holder` and `ERC1155Holder` in an order that keeps the inheritance graph consistent when a contract lists `ERC1155Holder, ERC721Holder` without an explicit `ERC165`. `Governor` now inherits the holders instead of implementing `IERC721Receiver` and `IERC1155Receiver` itself, and `TimelockController` lists `ERC1155Holder` before `ERC721Holder`. This changes the linearization of both contracts, so overrides of `supportsInterface` and of the receiver hooks in derived contracts may need to list `ERC1155Holder` or `ERC721Holder`.
