---
'openzeppelin-solidity': minor
---

`PaymasterERC20`: Add a `_fetchPrefunder` virtual function, called once per validation, and pass its result to `_postOpGasBudget` and `_prefund`. This replaces `_fetchGuarantor` in `PaymasterERC20Guarantor`: implementations must override `_fetchPrefunder` instead, and return `super._fetchPrefunder(userOp)` rather than `address(0)` when there is no guarantor.
