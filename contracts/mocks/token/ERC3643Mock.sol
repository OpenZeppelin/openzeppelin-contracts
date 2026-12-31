// SPDX-License-Identifier: MIT

pragma solidity ^0.8.31;

import {Ownable} from "../../access/Ownable.sol";
import {IERC20} from "../../interfaces/IERC20.sol";
import {IERC3643, IERC3643Identity} from "../../interfaces/IERC3643.sol";
import {ERC20} from "../../token/ERC20/ERC20.sol";
import {ERC3643} from "../../token/ERC3643/ERC3643.sol";
import {ERC165} from "../../utils/introspection/ERC165.sol";

contract ERC3643Mock is ERC3643, Ownable {
    constructor(
        string memory name_,
        string memory symbol_,
        address identityRegistry_,
        address compliance_,
        address onchainID_,
        address owner_
    ) ERC20(name_, symbol_) ERC3643(identityRegistry_, compliance_, onchainID_) Ownable(owner_) {}

    // Agents are not modeled: only the owner passes the admin check.
    function _checkAdmin() internal view override {
        _checkOwner();
    }
}

/// @dev Token that answers the {IERC3643} interface ID through ERC-165, to check the ID against the ERC.
contract ERC3643ERC165Mock is ERC3643Mock, ERC165 {
    constructor(
        string memory name_,
        string memory symbol_,
        address identityRegistry_,
        address compliance_,
        address onchainID_,
        address owner_
    ) ERC3643Mock(name_, symbol_, identityRegistry_, compliance_, onchainID_, owner_) {}

    function supportsInterface(bytes4 interfaceId) public view virtual override returns (bool) {
        return interfaceId == type(IERC3643).interfaceId || super.supportsInterface(interfaceId);
    }
}

/// @dev Token whose {isFrozen} also reports a global freeze set by the test, on top of the wallet freeze.
contract ERC3643GlobalFreezeMock is ERC3643Mock {
    bool private _globalFreeze;

    constructor(
        string memory name_,
        string memory symbol_,
        address identityRegistry_,
        address compliance_,
        address onchainID_,
        address owner_
    ) ERC3643Mock(name_, symbol_, identityRegistry_, compliance_, onchainID_, owner_) {}

    function setGlobalFreeze(bool globalFreeze) public {
        _globalFreeze = globalFreeze;
    }

    function isFrozen(address account) public view override returns (bool) {
        return super.isFrozen(account) || _globalFreeze;
    }
}

/// @dev Token whose {getFrozenTokens} also reports a hold set by the test, on top of the stored frozen amount.
contract ERC3643HoldMock is ERC3643Mock {
    mapping(address account => uint256) private _holds;

    constructor(
        string memory name_,
        string memory symbol_,
        address identityRegistry_,
        address compliance_,
        address onchainID_,
        address owner_
    ) ERC3643Mock(name_, symbol_, identityRegistry_, compliance_, onchainID_, owner_) {}

    function setHold(address account, uint256 value) public {
        _holds[account] = value;
    }

    function getFrozenTokens(address account) public view override returns (uint256) {
        return super.getFrozenTokens(account) + _holds[account];
    }
}

/// @dev Identity registry where a wallet is verified when the identity it is registered with is verified.
contract ERC3643IdentityRegistryMock {
    mapping(address user => IERC3643Identity) private _identities;
    mapping(address user => uint16) private _countries;
    mapping(IERC3643Identity identity => bool) private _verified;

    event IdentityRegistered(address indexed investorAddress, IERC3643Identity indexed identity);
    event IdentityRemoved(address indexed investorAddress, IERC3643Identity indexed identity);

    error ERC3643IdentityRegistryMockAlreadyRegistered(address user);
    error ERC3643IdentityRegistryMockNotRegistered(address user);

    function setIdentity(address user, IERC3643Identity identity_) public {
        _identities[user] = identity_;
    }

    function setVerified(IERC3643Identity identity_, bool verified) public {
        _verified[identity_] = verified;
    }

    // Follows the ERC requirements: a wallet is registered once and deleted only if registered.
    function registerIdentity(address user, IERC3643Identity identity_, uint16 country) public {
        require(address(_identities[user]) == address(0), ERC3643IdentityRegistryMockAlreadyRegistered(user));
        _identities[user] = identity_;
        _countries[user] = country;
        emit IdentityRegistered(user, identity_);
    }

    function deleteIdentity(address user) public {
        IERC3643Identity identity_ = _identities[user];
        require(address(identity_) != address(0), ERC3643IdentityRegistryMockNotRegistered(user));
        delete _identities[user];
        delete _countries[user];
        emit IdentityRemoved(user, identity_);
    }

    function identity(address user) public view returns (IERC3643Identity) {
        return _identities[user];
    }

    function investorCountry(address user) public view returns (uint16) {
        return _countries[user];
    }

    function isVerified(address user) public view returns (bool) {
        IERC3643Identity identity_ = _identities[user];
        return address(identity_) != address(0) && _verified[identity_];
    }
}

/// @dev Compliance whose answer to `canTransfer` is set by the test, and that records every notification.
contract ERC3643ComplianceMock {
    bool private _canTransfer = true;

    event Transferred(address from, address to, uint256 amount);
    event Created(address to, uint256 amount);
    event Destroyed(address from, uint256 amount);

    function setCanTransfer(bool canTransfer_) public {
        _canTransfer = canTransfer_;
    }

    function canTransfer(address, address, uint256) public view returns (bool) {
        return _canTransfer;
    }

    function transferred(address from, address to, uint256 amount) public virtual {
        emit Transferred(from, to, amount);
    }

    function created(address to, uint256 amount) public {
        emit Created(to, amount);
    }

    function destroyed(address from, uint256 amount) public {
        emit Destroyed(from, amount);
    }
}

/// @dev Compliance that, once armed, spends `to`'s tokens from its `transferred` notification.
contract ERC3643ReentrantComplianceMock is ERC3643ComplianceMock {
    address private _receiver;
    uint256 private _amount;

    function setReentry(address receiver, uint256 amount) public {
        _receiver = receiver;
        _amount = amount;
    }

    function transferred(address from, address to, uint256 amount) public override {
        super.transferred(from, to, amount);
        uint256 reentryAmount = _amount;
        if (reentryAmount > 0) {
            _amount = 0; // reenter once
            IERC20(msg.sender).transferFrom(to, _receiver, reentryAmount);
        }
    }
}
