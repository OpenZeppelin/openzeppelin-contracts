---
'openzeppelin-solidity': major
---

`Governor`: Reorder the fields of `ProposalCore` so that all values used to compute a proposal's state (`voteStart`, `voteDuration`, `etaSeconds`, `executed` and `canceled`) share a single storage slot, with `proposer` moved to a second slot. This changes the storage layout.
