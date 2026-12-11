---
'openzeppelin-solidity': patch
---

`Base64`: Reject a one-character input and a padding character that is not at the end of a 4-character quantum. `decode("A")` used to return empty bytes, and `decode("TQ=")` used to return `0x4d00`.
