---
'openzeppelin-solidity': patch
---

`PaymasterERC20`: Measure the cost of creating the prefunder's token balance slot when sending the refund, and deduct it from the refunded amount.
