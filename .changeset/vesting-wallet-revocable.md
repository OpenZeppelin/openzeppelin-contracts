---
'openzeppelin-solidity': minor
---

`VestingWalletRevocable`: Add an extension of `VestingWallet` that allows the owner to revoke the vesting schedule, returning the unvested assets to the owner while the vested assets remain claimable. Once revoked, the schedule is frozen at the revocation time and cannot be reinstated.
