---
'openzeppelin-solidity': patch
---

`Governor`: Report a proposal as `Queued` as soon as it is queued, including before its voting deadline. This lets the timelock extensions check the timelock for proposals queued early through `GovernorSuperQuorum`, whatever the inheritance order, so that `state` no longer returns `Queued` for a proposal that was executed, canceled or expired in the timelock.
