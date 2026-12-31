---
'openzeppelin-solidity': patch
---

`MultiSignerERC7913`: Validate inner `bytes` element offsets and lengths in `_tryDecodeMultisignatureCalldata` so malformed multisignature payloads return `false` instead of reverting.
