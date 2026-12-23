---
'openzeppelin-solidity': patch
---

`BridgeFungible`, `BridgeNonFungible` and `BridgeMultiToken`: Reject crosschain transfers to the zero address on EVM destinations. The accepted receivers can be customized by overriding `CrosschainLinked._isValidReceiver`.
