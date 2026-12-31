---
'openzeppelin-solidity': patch
---

`WebAuthn`: Verification now checks that the caller-provided `typeIndex` and `challengeIndex` point at the first delimited `type` and `challenge` fields in `clientDataJSON`, instead of trusting the indices to interpret the signed JSON. An index pointing at an embedded copy of the expected value (or at a duplicate field shadowing the real one) no longer validates. (#6649)
