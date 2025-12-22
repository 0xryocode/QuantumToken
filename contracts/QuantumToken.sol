// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC721Enumerable} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {FHE, euint64, euint8} from "@fhevm/solidity/lib/FHE.sol";

contract QuantumToken is ERC721Enumerable, ZamaEthereumConfig {
    uint256 private _nextTokenId = 1;
    uint256 private constant CLAIM_INTERVAL = 1 days;

    mapping(uint256 tokenId => euint8) private _quantumValues;
    mapping(uint256 tokenId => uint256) private _lastClaimAt;
    mapping(address user => euint64) private _claimedBalances;

    event QuantumMinted(address indexed owner, uint256 indexed tokenId, euint8 encryptedValue);
    event QuantumClaimed(address indexed owner, uint256 indexed tokenId, euint64 encryptedAmount, uint256 availableAt);

    error ClaimTooSoon(uint256 availableAt);
    error NotTokenOwner();

    constructor() ERC721("Quantum NFT", "QNFT") {}

    function mintQuantumToken() external returns (uint256 tokenId) {
        tokenId = _nextTokenId++;

        euint8 randomValue = FHE.add(FHE.rem(FHE.randEuint8(), 100), FHE.asEuint8(1));

        _quantumValues[tokenId] = randomValue;
        _lastClaimAt[tokenId] = 0;

        _safeMint(msg.sender, tokenId);

        FHE.allow(randomValue, msg.sender);
        FHE.allowThis(randomValue);

        emit QuantumMinted(msg.sender, tokenId, randomValue);
    }

    function encryptedQuantumValue(uint256 tokenId) external view returns (euint8) {
        _requireOwned(tokenId);
        return _quantumValues[tokenId];
    }

    function tokensOfOwner(address owner) external view returns (uint256[] memory) {
        uint256 count = balanceOf(owner);
        uint256[] memory tokenIds = new uint256[](count);

        for (uint256 i = 0; i < count; i++) {
            tokenIds[i] = tokenOfOwnerByIndex(owner, i);
        }

        return tokenIds;
    }

    function nextClaimTimestamp(uint256 tokenId) public view returns (uint256) {
        _requireOwned(tokenId);

        uint256 lastClaim = _lastClaimAt[tokenId];
        if (lastClaim == 0) {
            return block.timestamp;
        }

        return lastClaim + CLAIM_INTERVAL;
    }

    function encryptedClaimedBalance(address user) external view returns (euint64) {
        return _claimedBalances[user];
    }

    function claimQuantum(uint256 tokenId) external returns (euint64) {
        if (ownerOf(tokenId) != msg.sender) {
            revert NotTokenOwner();
        }

        uint256 availableAt = nextClaimTimestamp(tokenId);
        if (block.timestamp < availableAt) {
            revert ClaimTooSoon(availableAt);
        }

        euint64 claimAmount = FHE.asEuint64(_quantumValues[tokenId]);
        euint64 updatedBalance = FHE.add(_claimedBalances[msg.sender], claimAmount);

        _claimedBalances[msg.sender] = updatedBalance;
        _lastClaimAt[tokenId] = block.timestamp;

        FHE.allow(claimAmount, msg.sender);
        FHE.allowThis(claimAmount);

        FHE.allow(updatedBalance, msg.sender);
        FHE.allowThis(updatedBalance);

        FHE.allow(_quantumValues[tokenId], msg.sender);
        FHE.allowThis(_quantumValues[tokenId]);

        emit QuantumClaimed(msg.sender, tokenId, claimAmount, block.timestamp + CLAIM_INTERVAL);

        return claimAmount;
    }

    function _update(address to, uint256 tokenId, address auth) internal override(ERC721Enumerable) returns (address) {
        address previousOwner = super._update(to, tokenId, auth);

        if (to != address(0)) {
            euint8 storedValue = _quantumValues[tokenId];
            FHE.allow(storedValue, to);
            FHE.allowThis(storedValue);
        }

        return previousOwner;
    }

    function supportsInterface(bytes4 interfaceId) public view override(ERC721Enumerable) returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}
