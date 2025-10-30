// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

/**
 * @title CheckersEscrow
 * @dev Escrow contract for Onchain Checkers game
 * Handles USDC staking, winner payouts, and platform fees
 */
contract CheckersEscrow is Ownable {
    using SafeERC20 for IERC20;
    using ECDSA for bytes32;
    using MessageHashUtils for bytes32;

    // ====== State Variables ======

    IERC20 public immutable usdc;
    address public feeRecipient;
    address public authorizedSigner; // Backend signer address
    uint256 public constant FEE_BASIS_POINTS = 50; // 0.5% = 50/10000
    uint256 public constant BASIS_POINTS = 10000;
    uint256 public gameIdCounter;

    enum GameStatus {
        WAITING,    // Waiting for opponent
        ACTIVE,     // Both players joined
        COMPLETED,  // Winner reported
        CANCELLED   // Game cancelled
    }

    struct Game {
        uint256 gameId;
        address player1;
        address player2;
        uint256 stake;
        bytes32 ruleSet;
        GameStatus status;
        address winner;
        uint256 createdAt;
    }

    // ====== Mappings ======

    mapping(uint256 => Game) public games;
    mapping(bytes32 => bool) public usedSignatures;

    // ====== Events ======

    event GameCreated(
        uint256 indexed gameId,
        address indexed player1,
        uint256 stake,
        bytes32 ruleSet
    );

    event GameJoined(
        uint256 indexed gameId,
        address indexed player2,
        uint256 totalStake
    );

    event WinnerReported(
        uint256 indexed gameId,
        address indexed winner,
        uint256 payout,
        uint256 fee
    );

    event GameCancelled(uint256 indexed gameId, address indexed player);

    event FeesWithdrawn(address indexed recipient, uint256 amount);

    event FeeRecipientUpdated(address indexed oldRecipient, address indexed newRecipient);

    event AuthorizedSignerUpdated(address indexed oldSigner, address indexed newSigner);

    // ====== Errors ======

    error InvalidStake();
    error GameNotFound();
    error GameNotWaiting();
    error GameNotActive();
    error AlreadyJoined();
    error Unauthorized();
    error InvalidSignature();
    error SignatureAlreadyUsed();
    error InsufficientBalance();
    error TransferFailed();

    // ====== Constructor ======

    constructor(
        address _usdc,
        address _feeRecipient,
        address _authorizedSigner
    ) Ownable(msg.sender) {
        require(_usdc != address(0), "Invalid USDC address");
        require(_feeRecipient != address(0), "Invalid fee recipient");
        require(_authorizedSigner != address(0), "Invalid authorized signer");

        usdc = IERC20(_usdc);
        feeRecipient = _feeRecipient;
        authorizedSigner = _authorizedSigner;
    }

    // ====== External Functions ======

    /**
     * @dev Create a new game with USDC stake
     * @param stake Amount of USDC to stake (in smallest unit)
     * @param ruleSet Identifier for the checkers rule variant
     */
    function createGame(uint256 stake, bytes32 ruleSet) external returns (uint256) {
        if (stake == 0) revert InvalidStake();

        gameIdCounter++;
        uint256 gameId = gameIdCounter;

        // Transfer stake from player1
        usdc.safeTransferFrom(msg.sender, address(this), stake);

        games[gameId] = Game({
            gameId: gameId,
            player1: msg.sender,
            player2: address(0),
            stake: stake,
            ruleSet: ruleSet,
            status: GameStatus.WAITING,
            winner: address(0),
            createdAt: block.timestamp
        });

        emit GameCreated(gameId, msg.sender, stake, ruleSet);

        return gameId;
    }

    /**
     * @dev Join an existing game as player2
     * @param gameId The ID of the game to join
     */
    function joinGame(uint256 gameId) external {
        Game storage game = games[gameId];

        if (game.player1 == address(0)) revert GameNotFound();
        if (game.status != GameStatus.WAITING) revert GameNotWaiting();
        if (game.player1 == msg.sender) revert AlreadyJoined();

        // Transfer stake from player2
        usdc.safeTransferFrom(msg.sender, address(this), game.stake);

        game.player2 = msg.sender;
        game.status = GameStatus.ACTIVE;

        emit GameJoined(gameId, msg.sender, game.stake * 2);
    }

    /**
     * @dev Report winner and distribute funds
     * @param gameId The ID of the completed game
     * @param winner Address of the winning player
     * @param signature Backend signature authorizing the payout
     */
    function reportWinner(
        uint256 gameId,
        address winner,
        bytes memory signature
    ) external {
        Game storage game = games[gameId];

        if (game.player1 == address(0)) revert GameNotFound();
        if (game.status != GameStatus.ACTIVE) revert GameNotActive();
        if (winner != game.player1 && winner != game.player2) revert Unauthorized();

        // Verify signature
        bytes32 messageHash = keccak256(abi.encodePacked(gameId, winner));
        bytes32 ethSignedMessageHash = messageHash.toEthSignedMessageHash();

        address recoveredSigner = ethSignedMessageHash.recover(signature);
        if (recoveredSigner != authorizedSigner) revert InvalidSignature();
        if (usedSignatures[messageHash]) revert SignatureAlreadyUsed();

        usedSignatures[messageHash] = true;

        // Calculate payout and fee
        uint256 totalStake = game.stake * 2;
        uint256 fee = (totalStake * FEE_BASIS_POINTS) / BASIS_POINTS;
        uint256 payout = totalStake - fee;

        // Update game state
        game.winner = winner;
        game.status = GameStatus.COMPLETED;

        // Transfer payout to winner
        usdc.safeTransfer(winner, payout);

        emit WinnerReported(gameId, winner, payout, fee);
    }

    /**
     * @dev Cancel a game that hasn't started yet
     * @param gameId The ID of the game to cancel
     */
    function cancelGame(uint256 gameId) external {
        Game storage game = games[gameId];

        if (game.player1 == address(0)) revert GameNotFound();
        if (game.status != GameStatus.WAITING) revert GameNotWaiting();
        if (game.player1 != msg.sender) revert Unauthorized();

        game.status = GameStatus.CANCELLED;

        // Refund stake to player1
        usdc.safeTransfer(game.player1, game.stake);

        emit GameCancelled(gameId, msg.sender);
    }

    /**
     * @dev Withdraw accumulated fees (only owner)
     */
    function withdrawFees() external onlyOwner {
        uint256 balance = usdc.balanceOf(address(this));
        if (balance == 0) revert InsufficientBalance();

        usdc.safeTransfer(feeRecipient, balance);

        emit FeesWithdrawn(feeRecipient, balance);
    }

    /**
     * @dev Update fee recipient address (only owner)
     * @param newFeeRecipient New fee recipient address
     */
    function setFeeRecipient(address newFeeRecipient) external onlyOwner {
        require(newFeeRecipient != address(0), "Invalid address");
        address oldRecipient = feeRecipient;
        feeRecipient = newFeeRecipient;
        emit FeeRecipientUpdated(oldRecipient, newFeeRecipient);
    }

    /**
     * @dev Update authorized signer address (only owner)
     * @param newSigner New authorized signer address
     */
    function setAuthorizedSigner(address newSigner) external onlyOwner {
        require(newSigner != address(0), "Invalid address");
        address oldSigner = authorizedSigner;
        authorizedSigner = newSigner;
        emit AuthorizedSignerUpdated(oldSigner, newSigner);
    }

    // ====== View Functions ======

    /**
     * @dev Get game details
     * @param gameId The ID of the game
     */
    function getGame(uint256 gameId) external view returns (Game memory) {
        return games[gameId];
    }

    /**
     * @dev Get current game ID counter
     */
    function getCurrentGameId() external view returns (uint256) {
        return gameIdCounter;
    }
}
