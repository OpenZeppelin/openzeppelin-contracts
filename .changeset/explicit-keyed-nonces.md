---
'openzeppelin-solidity': major
---

[BREAKING] `NoncesKeyed`: Use `_useCheckedNonce(owner, key, nonce)` for keyed nonces. The two-argument overload now checks only the default sequence (key zero).
