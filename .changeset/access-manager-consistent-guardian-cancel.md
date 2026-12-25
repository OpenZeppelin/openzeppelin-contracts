---
'openzeppelin-solidity': minor
---

[Breaking change] `AccessManager`: Only allow guardians of the role that authorizes a scheduled operation to cancel it. A role assigned through `setTargetFunctionRole` to an admin function of the manager, or assigned to `setAuthority` before v5.7, no longer lets that role's guardians cancel the corresponding operations.
