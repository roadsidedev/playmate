// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title PokerEscrowV1
 * @notice Multi-player escrow for peer-to-peer poker games (2–9 players).
 * @dev Server-authoritative model: backend manages all game logic (dealing, betting
 *      rounds, hand ranking, side pots) off-chain, then signs a final payout
 *      distribution. The contract verifies the EIP-712 signature and executes
 *      the transfers — same trust model as CheckersEscrowV4.
 *
 * KEY DIFFERENCES FROM CheckersEscrowV4:
 * - players[] array instead of host/opponent pair (2–9 players)
 * - Settlement takes recipients[] + amounts[] for multi-winner/side-pot distribution
 * - Host starts the game explicitly (WAITING → ACTIVE) once enough players join
 * - Timeout and cancel refund all deposited players
 *
 * VARIANTS:
 * - Texas Hold'em: 2 hole cards + 5 community cards, 4 betting rounds
 * - Omaha: 4 hole cards + 5 community cards, must use exactly 2 hole cards
 * - Seven-Card Stud: 7 cards dealt per player (3 down, 4 up), no community cards
 *
 * SETTLEMENT:
 * - Backend resolves hand rankings, side pots, and split pots off-chain
 * - Signs PokerResult(gameId, payoutHash, deadline) via EIP-712
 * - payoutHash = keccak256(abi.encode(recipients[], amounts[]))
 * - Contract verifies signature, deducts 1% platform fee, distributes payouts
 */
contract PokerEscrowV1 is EIP712, ReentrancyGuard, Pausable, AccessControl {
    using SafeERC20 for IERC20;
    using ECDSA for bytes32;

    // ═══════════════════════════════════════════════════════════════════════════
    // ROLES
    // ═══════════════════════════════════════════════════════════════════════════

    bytes32 public constant GAME_SIGNER_ROLE = keccak256("GAME_SIGNER_ROLE");
    bytes32 public constant RELAYER_ROLE     = keccak256("RELAYER_ROLE");
    bytes32 public constant FEE_COLLECTOR_ROLE = keccak256("FEE_COLLECTOR_ROLE");

    // ═══════════════════════════════════════════════════════════════════════════
    // CONSTANTS
    // ═══════════════════════════════════════════════════════════════════════════

    uint256 public constant GAME_TIMEOUT          = 24 hours;
    uint256 public constant MIN_SIGNATURE_VALIDITY = 5 minutes;
    uint256 public constant PLATFORM_FEE_BPS      = 100; // 1% on active game settlement
    uint256 public constant TIMEOUT_FEE_BPS       = 25;  // 0.25% per player on timeout

    uint8 public constant MIN_PLAYERS = 2;
    uint8 public constant MAX_PLAYERS = 9;

    // ═══════════════════════════════════════════════════════════════════════════
    // STATE
    // ═══════════════════════════════════════════════════════════════════════════

    uint256 public gameNonce;

    mapping(address => bool)    public isTokenWhitelisted;
    mapping(address => uint256) public minStakeAmount;
    mapping(address => uint256) public accumulatedFees;

    // Pull-payment refunds: gameId → player → claimable amount (Fix #1)
    mapping(uint256 => mapping(address => uint256)) public pendingRefunds;

    // ═══════════════════════════════════════════════════════════════════════════
    // TYPES
    // ═══════════════════════════════════════════════════════════════════════════

    enum PokerVariant {
        TEXAS_HOLDEM,    // 0
        OMAHA,           // 1
        SEVEN_CARD_STUD  // 2
    }

    enum PokerGameState {
        NON_EXISTENT,  // Default — game never created
        WAITING,       // Table open, accepting buy-ins (host deposited, ≥1 more slot open)
        ACTIVE,        // Game in progress (host called startGame)
        COMPLETED,     // Settled with signed payout distribution
        CANCELLED      // Cancelled by host/admin or timed out
    }

    /// @notice Core table data. Player list stored separately in gamePlayers[].
    struct PokerGame {
        uint96 gameId;
        uint96 buyInAmount;    // Fixed buy-in per seat, in token base units
        uint32 startTime;      // Set when host calls startGame()
        uint8  maxPlayers;     // 2–9 seats
        uint8  playerCount;    // Seats filled so far
        PokerVariant   variant;
        PokerGameState state;
        address token;
        address host;
    }

    mapping(uint256 => PokerGame)   public games;
    mapping(uint256 => address[])   public gamePlayers; // gameId → ordered seat list

    // ═══════════════════════════════════════════════════════════════════════════
    // EIP-712
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * @dev payoutHash = keccak256(abi.encode(recipients[], amounts[]))
     *      Backend must compute the same hash before signing.
     */
    bytes32 private constant POKER_RESULT_TYPEHASH =
        keccak256("PokerResult(uint256 gameId,bytes32 payoutHash,uint256 deadline)");

    // ═══════════════════════════════════════════════════════════════════════════
    // EVENTS
    // ═══════════════════════════════════════════════════════════════════════════

    event TableCreated(
        uint256 indexed gameId,
        address indexed host,
        uint8   maxPlayers,
        PokerVariant variant,
        address token,
        uint96  buyIn
    );
    event PlayerJoined(uint256 indexed gameId, address indexed player, uint8 seatIndex);
    event TableStarted(uint256 indexed gameId, uint8 playerCount, uint32 startTime);
    event TableSettled(uint256 indexed gameId, address[] recipients, uint256[] amounts, uint256 fee);
    event TableCancelled(uint256 indexed gameId);
    event PlayerRefunded(uint256 indexed gameId, address indexed player, uint256 amount);
    event RefundPending(uint256 indexed gameId, address indexed player, uint256 amount);
    event FeesWithdrawn(address indexed token, address indexed recipient, uint256 amount);
    event TokenConfigUpdated(address indexed token, bool status, uint256 minStake);

    // ═══════════════════════════════════════════════════════════════════════════
    // ERRORS
    // ═══════════════════════════════════════════════════════════════════════════

    error ZeroAddress();
    error InvalidStake(uint256 sent, uint256 required);
    error BuyInTooLarge(uint256 sent, uint256 max);
    error TokenNotSupported(address token);
    error TableNotWaiting(uint256 gameId);
    error TableNotActive(uint256 gameId);
    error AlreadyJoined(address player);
    error TableFull(uint256 gameId);
    error NotEnoughPlayers(uint8 current, uint8 minimum);
    error Unauthorized(address caller);
    error InvalidMaxPlayers(uint8 value);
    error RecipientsAmountsMismatch();
    error DuplicateRecipient(address recipient);
    error InvalidPayoutSum(uint256 sum, uint256 expected);
    error PayoutRecipientNotPlayer(address recipient);
    error SignatureExpired(uint256 deadline);
    error InvalidSignature();
    error TimeoutNotReached(uint256 current, uint256 required);
    error MinStakeTooLow(uint256 minStake);
    error NothingToClaim();

    // ═══════════════════════════════════════════════════════════════════════════
    // CONSTRUCTOR
    // ═══════════════════════════════════════════════════════════════════════════

    constructor(
        address _admin,
        address _signer,
        address _relayer,
        address _feeCollector
    ) EIP712("PokerPvPEscrow", "1") {
        if (_admin == address(0) || _signer == address(0) ||
            _relayer == address(0) || _feeCollector == address(0)) {
            revert ZeroAddress();
        }
        _grantRole(DEFAULT_ADMIN_ROLE, _admin);
        _grantRole(GAME_SIGNER_ROLE,   _signer);
        _grantRole(RELAYER_ROLE,       _relayer);
        _grantRole(FEE_COLLECTOR_ROLE, _feeCollector);
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // TABLE LIFECYCLE
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * @notice Host creates a poker table and deposits their buy-in.
     * @param _token     Whitelisted ERC20 (e.g. USDC)
     * @param _buyIn     Fixed buy-in per seat in token base units
     * @param _maxPlayers 2–9 seats
     * @param _variant   Game variant (Texas Hold'em / Omaha / Seven-Card Stud)
     * @return gameId    Auto-generated table ID (collision-free via nonce)
     */
    function createTable(
        address      _token,
        uint256      _buyIn,
        uint8        _maxPlayers,
        PokerVariant _variant
    ) external nonReentrant whenNotPaused returns (uint256 gameId) {
        if (!isTokenWhitelisted[_token])          revert TokenNotSupported(_token);
        if (_buyIn < minStakeAmount[_token])       revert InvalidStake(_buyIn, minStakeAmount[_token]);
        if (_buyIn > type(uint96).max)             revert BuyInTooLarge(_buyIn, type(uint96).max);
        if (_maxPlayers < MIN_PLAYERS || _maxPlayers > MAX_PLAYERS) {
            revert InvalidMaxPlayers(_maxPlayers);
        }

        gameId = ++gameNonce;

        IERC20(_token).safeTransferFrom(msg.sender, address(this), _buyIn);

        games[gameId] = PokerGame({
            gameId:      uint96(gameId),
            buyInAmount: uint96(_buyIn),
            startTime:   0,
            maxPlayers:  _maxPlayers,
            playerCount: 1,
            variant:     _variant,
            state:       PokerGameState.WAITING,
            token:       _token,
            host:        msg.sender
        });

        gamePlayers[gameId].push(msg.sender);

        emit TableCreated(gameId, msg.sender, _maxPlayers, _variant, _token, uint96(_buyIn));
        emit PlayerJoined(gameId, msg.sender, 0);
    }

    /**
     * @notice Join a waiting table by depositing the buy-in.
     * @param _gameId Table to join
     * @dev Anyone can join up to maxPlayers. Once full, joinTable reverts.
     */
    function joinTable(uint256 _gameId) external nonReentrant whenNotPaused {
        PokerGame storage game = games[_gameId];

        if (game.state != PokerGameState.WAITING) revert TableNotWaiting(_gameId);
        if (game.playerCount >= game.maxPlayers)  revert TableFull(_gameId);

        address[] storage players = gamePlayers[_gameId];
        for (uint256 i = 0; i < players.length; i++) {
            if (players[i] == msg.sender) revert AlreadyJoined(msg.sender);
        }

        IERC20(game.token).safeTransferFrom(msg.sender, address(this), game.buyInAmount);

        uint8 seatIndex = game.playerCount;
        game.playerCount++;
        players.push(msg.sender);

        emit PlayerJoined(_gameId, msg.sender, seatIndex);
    }

    /**
     * @notice Host (or relayer) starts the game once ≥2 players are seated.
     * @dev Transitions WAITING → ACTIVE. Backend begins dealing after this event.
     * @param _gameId Table to start
     */
    function startGame(uint256 _gameId) external nonReentrant whenNotPaused {
        PokerGame storage game = games[_gameId];

        if (game.state != PokerGameState.WAITING) revert TableNotWaiting(_gameId);
        if (msg.sender != game.host && !hasRole(RELAYER_ROLE, msg.sender)) {
            revert Unauthorized(msg.sender);
        }
        if (game.playerCount < MIN_PLAYERS) {
            revert NotEnoughPlayers(game.playerCount, MIN_PLAYERS);
        }

        game.state     = PokerGameState.ACTIVE;
        game.startTime = uint32(block.timestamp);

        emit TableStarted(_gameId, game.playerCount, uint32(block.timestamp));
    }

    /**
     * @notice Cancel a WAITING table and refund all seated players in full.
     * @dev Host or admin can cancel. No fee on cancel — game never started.
     * @param _gameId Table to cancel
     */
    function cancelTable(uint256 _gameId) external nonReentrant {
        PokerGame storage game = games[_gameId];

        if (game.state != PokerGameState.WAITING) revert TableNotWaiting(_gameId);
        if (msg.sender != game.host && !hasRole(DEFAULT_ADMIN_ROLE, msg.sender)) {
            revert Unauthorized(msg.sender);
        }

        game.state = PokerGameState.CANCELLED;

        // Pull-payment: record claimable amounts instead of pushing to avoid
        // a single reverting player address blocking all other refunds.
        address[] storage players = gamePlayers[_gameId];
        for (uint256 i = 0; i < players.length; i++) {
            pendingRefunds[_gameId][players[i]] += game.buyInAmount;
            emit RefundPending(_gameId, players[i], game.buyInAmount);
        }

        emit TableCancelled(_gameId);
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // SETTLEMENT — HYBRID MODEL (players OR relayer can submit)
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * @notice Settle a completed game with a server-signed payout distribution.
     * @param _gameId      Game to settle
     * @param _recipients  Addresses receiving payouts (subset of game players, e.g. winner(s))
     * @param _amounts     Gross payout per recipient — must sum to totalPot (buyIn × playerCount)
     * @param _deadline    Timestamp after which signature is invalid
     * @param _signature   EIP-712 signature from GAME_SIGNER_ROLE
     *
     * @dev The backend resolves all poker logic — hand rankings, side pots, split
     *      pots — entirely off-chain, then encodes the final distribution as
     *      (recipients[], amounts[]). The contract only validates the signature and
     *      that amounts sum to the correct totalPot, then deducts a 1% platform fee
     *      proportionally before sending each recipient their share.
     *
     * @dev Side pot example (3 players, 100 USDC buy-in each, 300 USDC pot):
     *      Backend resolves: playerA wins 180, playerB wins 120
     *      _recipients = [playerA, playerB], _amounts = [180e6, 120e6]
     *      After 1% fee (3 USDC): playerA gets 178.2, playerB gets 118.8
     */
    function settleGame(
        uint256          _gameId,
        address[] calldata _recipients,
        uint256[] calldata _amounts,
        uint256          _deadline,
        bytes    calldata _signature
    ) external nonReentrant whenNotPaused {
        PokerGame storage game = games[_gameId];

        // Fix #4: Restrict settlement submission to RELAYER_ROLE only.
        // Allowing any seated player to submit enabled front-running of the relayer
        // and selective submission of whichever signed result benefited that player.
        if (!hasRole(RELAYER_ROLE, msg.sender)) revert Unauthorized(msg.sender);

        if (game.state != PokerGameState.ACTIVE) revert TableNotActive(_gameId);

        if (_recipients.length != _amounts.length) revert RecipientsAmountsMismatch();

        // Fix: corrected deadline logic. The previous DeadlineTooShort guard made
        // SignatureExpired unreachable and silently rejected valid near-expiry submissions.
        if (block.timestamp > _deadline) revert SignatureExpired(_deadline);

        // Amounts must sum to the full pot
        uint256 totalPot  = uint256(game.buyInAmount) * uint256(game.playerCount);
        uint256 payoutSum = 0;
        for (uint256 i = 0; i < _amounts.length; i++) {
            if (!_isPlayerInGame(_gameId, _recipients[i])) {
                revert PayoutRecipientNotPlayer(_recipients[i]);
            }
            // Fix #5: Reject duplicate recipient addresses.
            // Without this check a compromised signer key could double-pay one player
            // and zero out all others by repeating an address in the array.
            for (uint256 j = 0; j < i; j++) {
                if (_recipients[j] == _recipients[i]) revert DuplicateRecipient(_recipients[i]);
            }
            payoutSum += _amounts[i];
        }
        if (payoutSum != totalPot) revert InvalidPayoutSum(payoutSum, totalPot);

        // Verify EIP-712 signature
        bytes32 payoutHash = keccak256(abi.encode(_recipients, _amounts));
        bytes32 structHash = keccak256(abi.encode(
            POKER_RESULT_TYPEHASH,
            _gameId,
            payoutHash,
            _deadline
        ));
        bytes32 digest = _hashTypedDataV4(structHash);
        address signer  = ECDSA.recover(digest, _signature);
        if (!hasRole(GAME_SIGNER_ROLE, signer)) revert InvalidSignature();

        game.state = PokerGameState.COMPLETED;

        // Deduct 1% platform fee from totalPot, distribute remainder proportionally
        uint256 fee    = (totalPot * PLATFORM_FEE_BPS) / 10000;
        uint256 netPot = totalPot - fee;
        accumulatedFees[game.token] += fee;

        uint256 totalPaid = 0;
        for (uint256 i = 0; i < _recipients.length; i++) {
            // Proportional share of net pot: (grossAmount / totalPot) × netPot
            uint256 payout = (_amounts[i] * netPot) / totalPot;
            totalPaid += payout;
            if (payout > 0) {
                IERC20(game.token).safeTransfer(_recipients[i], payout);
            }
        }

        // Fix #2: Credit any truncation dust to accumulated fees so every wei is
        // recoverable. Without this, integer division leaves a permanent contract
        // balance gap outside accumulatedFees that no function can ever drain.
        uint256 dust = netPot - totalPaid;
        if (dust > 0) accumulatedFees[game.token] += dust;

        emit TableSettled(_gameId, _recipients, _amounts, fee);
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // TIMEOUT PROTECTION
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * @notice Any seated player can reclaim buy-ins if the game is not settled
     *         within 24 hours of starting.
     * @param _gameId Timed-out game
     * @dev Charges 0.25% per player to deter deliberate stalls.
     */
    function claimTimeout(uint256 _gameId) external nonReentrant {
        PokerGame storage game = games[_gameId];

        if (!_isPlayerInGame(_gameId, msg.sender)) revert Unauthorized(msg.sender);
        if (game.state != PokerGameState.ACTIVE)   revert TableNotActive(_gameId);
        if (block.timestamp < uint256(game.startTime) + GAME_TIMEOUT) {
            revert TimeoutNotReached(
                block.timestamp,
                uint256(game.startTime) + GAME_TIMEOUT
            );
        }

        game.state = PokerGameState.CANCELLED;

        uint256 feePerPlayer    = (uint256(game.buyInAmount) * TIMEOUT_FEE_BPS) / 10000;
        uint256 refundPerPlayer = uint256(game.buyInAmount) - feePerPlayer;
        accumulatedFees[game.token] += feePerPlayer * uint256(game.playerCount);

        // Pull-payment: record claimable amounts instead of pushing to avoid
        // a single reverting player address blocking all other refunds.
        address[] storage players = gamePlayers[_gameId];
        for (uint256 i = 0; i < players.length; i++) {
            pendingRefunds[_gameId][players[i]] += refundPerPlayer;
            emit RefundPending(_gameId, players[i], refundPerPlayer);
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // ADMIN
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * @notice Emergency cancel by admin for stuck WAITING tables.
     * @dev Refunds all deposited players in full (no fee — game never started).
     */
    function emergencyCancel(uint256 _gameId) external nonReentrant onlyRole(DEFAULT_ADMIN_ROLE) {
        PokerGame storage game = games[_gameId];

        if (game.state != PokerGameState.WAITING) revert TableNotWaiting(_gameId);

        game.state = PokerGameState.CANCELLED;

        // Pull-payment: record claimable amounts instead of pushing to avoid
        // a single reverting player address blocking all other refunds.
        address[] storage players = gamePlayers[_gameId];
        for (uint256 i = 0; i < players.length; i++) {
            pendingRefunds[_gameId][players[i]] += game.buyInAmount;
            emit RefundPending(_gameId, players[i], game.buyInAmount);
        }

        emit TableCancelled(_gameId);
    }

    /**
     * @notice Claim a pending refund from a cancelled or timed-out game.
     * @dev Pull-payment counterpart to the push-refund loop removed from
     *      cancelTable / claimTimeout / emergencyCancel. Each player calls this
     *      independently so one reverting address cannot block others.
     * @param _gameId Game whose refund to claim
     */
    function claimRefund(uint256 _gameId) external nonReentrant {
        uint256 amount = pendingRefunds[_gameId][msg.sender];
        if (amount == 0) revert NothingToClaim();
        pendingRefunds[_gameId][msg.sender] = 0;
        IERC20(games[_gameId].token).safeTransfer(msg.sender, amount);
        emit PlayerRefunded(_gameId, msg.sender, amount);
    }

    /**
     * @notice Configure a whitelisted token and its minimum buy-in.
     */
    function setTokenConfig(
        address _token,
        bool    _status,
        uint256 _minStake
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (_token == address(0)) revert ZeroAddress();
        if (_status && _minStake == 0) revert MinStakeTooLow(_minStake);
        isTokenWhitelisted[_token] = _status;
        minStakeAmount[_token]     = _minStake;
        emit TokenConfigUpdated(_token, _status, _minStake);
    }

    /**
     * @notice Withdraw accumulated platform fees (pull-payment pattern).
     */
    function withdrawFees(address _token) external onlyRole(FEE_COLLECTOR_ROLE) nonReentrant {
        uint256 amount = accumulatedFees[_token];
        require(amount > 0, "No fees to withdraw");
        accumulatedFees[_token] = 0;
        IERC20(_token).safeTransfer(msg.sender, amount);
        emit FeesWithdrawn(_token, msg.sender, amount);
    }

    function pause()   external onlyRole(DEFAULT_ADMIN_ROLE) { _pause(); }
    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) { _unpause(); }

    // ═══════════════════════════════════════════════════════════════════════════
    // VIEW FUNCTIONS
    // ═══════════════════════════════════════════════════════════════════════════

    function getGame(uint256 _gameId) external view returns (PokerGame memory) {
        return games[_gameId];
    }

    function getPlayers(uint256 _gameId) external view returns (address[] memory) {
        return gamePlayers[_gameId];
    }

    function isPlayerInGame(uint256 _gameId, address _player) external view returns (bool) {
        return _isPlayerInGame(_gameId, _player);
    }

    function canTimeout(uint256 _gameId) external view returns (bool) {
        PokerGame storage game = games[_gameId];
        if (game.state != PokerGameState.ACTIVE) return false;
        return block.timestamp >= uint256(game.startTime) + GAME_TIMEOUT;
    }

    function timeUntilTimeout(uint256 _gameId) external view returns (uint256) {
        PokerGame storage game = games[_gameId];
        if (game.state != PokerGameState.ACTIVE) return 0;
        uint256 timeoutAt = uint256(game.startTime) + GAME_TIMEOUT;
        if (block.timestamp >= timeoutAt) return 0;
        return timeoutAt - block.timestamp;
    }

    function getTotalPot(uint256 _gameId) external view returns (uint256) {
        PokerGame storage game = games[_gameId];
        return uint256(game.buyInAmount) * uint256(game.playerCount);
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // INTERNAL
    // ═══════════════════════════════════════════════════════════════════════════

    function _isPlayerInGame(uint256 _gameId, address _player) internal view returns (bool) {
        address[] storage players = gamePlayers[_gameId];
        for (uint256 i = 0; i < players.length; i++) {
            if (players[i] == _player) return true;
        }
        return false;
    }
}
