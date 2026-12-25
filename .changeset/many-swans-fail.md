---
'openzeppelin-solidity': patch
---

`GovernorTimelockAccess`: Fix the execution plan of proposals calling the `AccessManager`'s own admin functions to apply the role and delay restrictions that depend on the call arguments.
