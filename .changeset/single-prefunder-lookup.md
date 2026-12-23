---
'openzeppelin-solidity': patch
---

`PaymasterERC20`: Add a `_fetchPrefunder` virtual function, called once per validation, and pass its result to `_postOpGasBudget` and `_prefund`. In `PaymasterERC20Guarantor`, it returns the guarantor, and `_prefund` now receives the guarantor as `prefunder_` for guaranteed operations.
