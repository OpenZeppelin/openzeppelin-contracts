---
'openzeppelin-solidity': minor
---

`CrosschainLinked`: Add a `_setLink` variant with a `gracePeriod` during which messages received through the previous gateway and counterpart are still accepted after a link is replaced, and a `getPreviousLink` getter. The existing `_setLink(address,bytes,bool)` is no longer virtual and uses a grace period of 0.
