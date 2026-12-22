---
'openzeppelin-solidity': patch
---

`AccessManager`: Consistently allow guardians of the role required by `canCall` to cancel a scheduled operation, including for `setAuthority`.
