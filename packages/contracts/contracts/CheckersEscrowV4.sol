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
 * @title CheckersEscrowV4
 * @notice Production-grade escrow with private game support and dual matchmaking modes.
 * @dev Implements EIP-712 for result verification and hybrid settlement (players OR relayer).
 * 
 * KEY FEATURES:
 * - Private games (invite-only with specific opponent)
 * - Public games (open matchmaking, anyone can join)
 * - Server-signed game results (EIP-712)
 * - Gasless settlement via relayer (optional)
 * - Player self-settlement (fallback)
 * - 24-hour timeout protection
 * - Multi-token support (USDC, USDT, DAI, etc.)
 * - Collision-free game IDs via global nonce
 * 
 * MATCHMAKING MODES:
 * 1. AUTOMATCH: Public games open to anyone (allowedOpponent = address(0))
 * 2. PRIVATE: Invite-only games restricted to specific opponent
 * 
 * @custom:security-contact security@yourproject.com
 */
contract CheckersEscrowV4 is EIP712, ReentrancyGuard, Pausable, AccessControl {
    using SafeERC20 for IERC20;
    using ECDSA for bytes32;

    // ═══════════════════════════════════════════════════════════════════════════
    // ROLES
    // ═══════════════════════════════════════════════════════════════════════════

    /// @notice Backend wallet that signs game results (Logic Authority)
    bytes32 public constant GAME_SIGNER_ROLE = keccak256("GAME_SIGNER_ROLE");
    
    /// @notice Backend wallet that pays gas for auto-settlements (Execution Authority)
    bytes32 public constant RELAYER_ROLE = keccak256("RELAYER_ROLE");
    
    /// @notice Cold wallet that receives platform fees
    bytes32 public constant FEE_COLLECTOR_ROLE = keccak256("FEE_COLLECTOR_ROLE");

    // ═══════════════════════════════════════════════════════════════════════════
    // STATE VARIABLES
    // ═══════════════════════════════════════════════════════════════════════════
    
    /// @notice Global nonce for collision-free game IDs
    uint256 public gameNonce;
    
    /// @notice Whitelisted tokens (USDC, USDT, DAI, etc.)
    mapping(address => bool) public isTokenWhitelisted;
    
    /// @notice Minimum stake in token's base units
    mapping(address => uint256) public minStakeAmount;
    
    /// @notice Accumulated platform fees per token (Pull Payment pattern)
    mapping(address => uint256) public accumulatedFees;

    /// @notice Timeout period after which players can reclaim funds if game not settled
    uint256 public constant GAME_TIMEOUT = 24 hours;
    
    /// @notice Minimum signature validity period
    uint256 public constant MIN_SIGNATURE_VALIDITY = 5 minutes;

    /// @notice Game states in lifecycle
    enum GameState { 
        NON_EXISTENT,  // Default state, game never created
        PENDING,       // Host deposited, waiting for opponent
        PLAYING,       // Both players deposited, game in progress
        COMPLETED,     // Game settled with winner/draw
        CANCELLED      // Game cancelled or timed out
    }

    /// @notice Core game data structure
    struct Game {
        uint96 gameId;         // Game identifier
        uint96 stakeAmount;    // Stake in token base units
        uint32 startTime;      // Unix timestamp when game started
        GameState state;       // Current game state
        address host;          // Player who created the game
        address opponent;      // Player who joined the game
        address token;         // ERC20 token address for stakes
        address allowedOpponent; // PRIVATE GAME: Specific opponent (or address(0) for public)
    }

    /// @notice Main storage for all games (gameId => Game)
    mapping(uint256 => Game) public games;

    // ═══════════════════════════════════════════════════════════════════════════
    // EIP-712 TYPE HASHES
    // ═══════════════════════════════════════════════════════════════════════════
    
    /// @notice EIP-712 typehash for game result messages
    bytes32 private constant GAME_RESULT_TYPEHASH = 
        keccak256("GameResult(uint256 gameId,uint8 outcome,uint256 deadline)");

    // ═══════════════════════════════════════════════════════════════════════════
    // EVENTS
    // ═══════════════════════════════════════════════════════════════════════════

    /// @notice Emitted when a host creates a new game
    event GameCreated(
        uint256 indexed gameId, 
        address indexed host, 
        address indexed token, 
        uint256 amount,
        address allowedOpponent,
        bool isPrivate
    );
    
    event GameJoined(
        uint256 indexed gameId, 
        address indexed opponent, 
        uint256 startTime
    );
    
    event GameCancelled(
        uint256 indexed gameId, 
        address indexed host
    );
    
    event GameSettled(
        uint256 indexed gameId, 
        address indexed winner, 
        uint256 payout, 
        uint256 fee
    );
    
    event GameDraw(
        uint256 indexed gameId, 
        address indexed playerA, 
        address indexed playerB, 
        uint256 refundPerPlayer, 
        uint256 totalFee
    );
    
    event GameTimedOut(
        uint256 indexed gameId, 
        address indexed claimant, 
        uint256 refundPerPlayer,
        uint256 totalFee
    );
    
    event FeesWithdrawn(
        address indexed token, 
        address indexed recipient, 
        uint256 amount
    );
    
    event TokenConfigUpdated(
        address indexed token, 
        bool status, 
        uint256 minStake
    );

    // ═══════════════════════════════════════════════════════════════════════════
    // ERRORS
    // ═══════════════════════════════════════════════════════════════════════════
    
    error ZeroAddress();
    error InvalidStake(uint256 sent, uint256 required);
    error TokenNotSupported(address token);
    error GameNotPending(uint256 gameId);
    error GameNotPlaying(uint256 gameId);
    error Unauthorized(address caller);
    error InvalidOpponent();
    error NotAllowedOpponent(address attempted, address required);
    error CannotJoinOwnGame();
    error InvalidOutcome(uint8 outcome);
    error SignatureExpired(uint256 deadline);
    error InvalidSignature();
    error TimeoutNotReached(uint256 currentTime, uint256 requiredTime);
    error DeadlineTooShort(uint256 deadline, uint256 minimum);
    error MinStakeTooLow(uint256 minStake);

    // ═══════════════════════════════════════════════════════════════════════════
    // CONSTRUCTOR
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * @notice Initializes the escrow contract with role assignments
     * @param _admin Address with admin privileges
     * @param _signer Backend address that signs game results
     * @param _relayer Backend address that executes gasless settlements
     * @param _feeCollector Cold wallet that receives platform fees
     */
    constructor(
        address _admin, 
        address _signer, 
        address _relayer,
        address _feeCollector
    ) EIP712("CheckersPvPEscrow", "4") {
        if (_admin == address(0) || 
            _signer == address(0) || 
            _relayer == address(0) || 
            _feeCollector == address(0)) {
            revert ZeroAddress();
        }

        _grantRole(DEFAULT_ADMIN_ROLE, _admin);
        _grantRole(GAME_SIGNER_ROLE, _signer);
        _grantRole(RELAYER_ROLE, _relayer);
        _grantRole(FEE_COLLECTOR_ROLE, _feeCollector);
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // CORE GAME LOGIC
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * @notice Host creates a new game and deposits stake
     * @param _token Address of whitelisted ERC20 token
     * @param _amount Stake amount in token's base units
     * @param _allowedOpponent Specific opponent address for PRIVATE games, or address(0) for PUBLIC games
     * @return gameId The unique game ID assigned by the contract
     * 
     * @dev COLLISION-FREE: Game ID is now auto-generated using global nonce
     * @dev MATCHMAKING MODES:
     *      - PUBLIC (Automatch): Set _allowedOpponent = address(0), anyone can join
     *      - PRIVATE (Invite): Set _allowedOpponent = specific address, only they can join
     * 
     * @dev Example Use Cases:
     *      - Streamer vs Viewer: createGame(USDC, 5e6, 0x...viewerAddress) → PRIVATE
     *      - Open Matchmaking: createGame(USDC, 5e6, address(0)) → PUBLIC
     */
    function createGame(
        address _token, 
        uint256 _amount,
        address _allowedOpponent
    ) external nonReentrant whenNotPaused returns (uint256 gameId) {
        // Input validation
        if (!isTokenWhitelisted[_token]) revert TokenNotSupported(_token);
        if (_amount < minStakeAmount[_token]) revert InvalidStake(_amount, minStakeAmount[_token]);
        
        // Cannot set self as allowed opponent
        if (_allowedOpponent == msg.sender) revert CannotJoinOwnGame();
        
        // Generate collision-free game ID
        gameId = ++gameNonce;

        // Transfer stake from host
        IERC20(_token).safeTransferFrom(msg.sender, address(this), _amount);

        // Store game data
        games[gameId] = Game({
            gameId: uint96(gameId),
            host: msg.sender,
            opponent: address(0),
            token: _token,
            stakeAmount: uint96(_amount),
            startTime: 0,
            state: GameState.PENDING,
            allowedOpponent: _allowedOpponent
        });

        emit GameCreated(
            gameId, 
            msg.sender, 
            _token, 
            _amount, 
            _allowedOpponent,
            _allowedOpponent != address(0) // isPrivate flag
        );
    }

    /**
     * @notice Opponent joins an existing game by matching the stake
     * @param _gameId ID of the game to join
     * 
     * @dev PRIVATE GAME PROTECTION:
     *      - If allowedOpponent != address(0), only that address can join
     *      - Prevents mempool sniping and front-running of private games
     *      - Public games (allowedOpponent == address(0)) allow anyone to join
     */
    function joinGame(uint256 _gameId) external nonReentrant whenNotPaused {
        Game storage game = games[_gameId];
        
        // State validation
        if (game.state != GameState.PENDING) revert GameNotPending(_gameId);
        if (msg.sender == game.host) revert CannotJoinOwnGame();

        // PRIVATE GAME PROTECTION
        if (game.allowedOpponent != address(0)) {
            // This is a PRIVATE game - only allowed opponent can join
            if (msg.sender != game.allowedOpponent) {
                revert NotAllowedOpponent(msg.sender, game.allowedOpponent);
            }
        }
        // PUBLIC game (allowedOpponent == address(0)) - anyone can join

        // Transfer opponent's stake
        IERC20(game.token).safeTransferFrom(msg.sender, address(this), game.stakeAmount);

        // Update game state
        game.opponent = msg.sender;
        game.state = GameState.PLAYING;
        game.startTime = uint32(block.timestamp);

        emit GameJoined(_gameId, msg.sender, block.timestamp);
    }

    /**
     * @notice Host cancels a game that hasn't been joined yet
     * @param _gameId ID of the game to cancel
     * @dev Refunds the host's stake in full (no fees)
     */
     function cancelGame(uint256 _gameId) external nonReentrant {
         Game storage game = games[_gameId];

         // Authorization checks
         if (game.state != GameState.PENDING) revert GameNotPending(_gameId);
         if (msg.sender != game.host) revert Unauthorized(msg.sender);

         // Update state before transfer (reentrancy protection)
         game.state = GameState.CANCELLED;
         
         // Refund host
         IERC20(game.token).safeTransfer(game.host, game.stakeAmount);

         emit GameCancelled(_gameId, msg.sender);
     }

     /**
      * @notice Emergency cancel by admin for stuck games (e.g., opponent never joined)
      * @param _gameId ID of the game to cancel
      * @dev Only callable by DEFAULT_ADMIN_ROLE as a support tool
      * @dev Refunds the host's stake in full (no fees), same as regular cancelGame
      */
     function emergencyCancel(uint256 _gameId) external nonReentrant onlyRole(DEFAULT_ADMIN_ROLE) {
         Game storage game = games[_gameId];

         // State validation
         if (game.state != GameState.PENDING) revert GameNotPending(_gameId);

         // Update state before transfer (reentrancy protection)
         game.state = GameState.CANCELLED;
         
         // Refund host
         IERC20(game.token).safeTransfer(game.host, game.stakeAmount);

         emit GameCancelled(_gameId, game.host);
     }

    // ═══════════════════════════════════════════════════════════════════════════
    // SETTLEMENT LOGIC - HYBRID MODEL
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * @notice Settles a completed game using server-signed result
     * @param _gameId ID of the game to settle
     * @param _outcome Result: 1 = Host wins, 2 = Opponent wins, 3 = Draw
     * @param _deadline Timestamp after which signature is invalid
     * @param _signature EIP-712 signature from GAME_SIGNER_ROLE
     * 
     * @dev HYBRID MODEL: Can be called by:
     *      - RELAYER_ROLE: For gasless UX (relayer pays gas)
     *      - Game host: For self-settlement if relayer is down
     *      - Game opponent: For self-settlement if relayer is down
     * 
     * @dev Fee Structure:
     *      - Win/Loss: 1% of total pot (both stakes)
     *      - Draw: 0.25% per player (0.5% total)
     */
    function settleGame(
        uint256 _gameId, 
        uint8 _outcome, 
        uint256 _deadline, 
        bytes calldata _signature
    ) external nonReentrant whenNotPaused {
        Game storage game = games[_gameId];
        
        // Authorization: Players OR Relayer can settle
        if (msg.sender != game.host && 
            msg.sender != game.opponent && 
            !hasRole(RELAYER_ROLE, msg.sender)) {
            revert Unauthorized(msg.sender);
        }
        
        // Input validation
        if (_outcome < 1 || _outcome > 3) revert InvalidOutcome(_outcome);
        if (_deadline < block.timestamp + MIN_SIGNATURE_VALIDITY) {
            revert DeadlineTooShort(_deadline, block.timestamp + MIN_SIGNATURE_VALIDITY);
        }
        if (block.timestamp > _deadline) revert SignatureExpired(_deadline);
        
        // State validation
        if (game.state != GameState.PLAYING) revert GameNotPlaying(_gameId);

        // Verify EIP-712 signature from GAME_SIGNER
        bytes32 structHash = keccak256(abi.encode(
            GAME_RESULT_TYPEHASH,
            _gameId,
            _outcome,
            _deadline
        ));
        
        bytes32 digest = _hashTypedDataV4(structHash);
        address signer = ECDSA.recover(digest, _signature);
        
        if (!hasRole(GAME_SIGNER_ROLE, signer)) revert InvalidSignature();

        // Mark game as completed
        game.state = GameState.COMPLETED;

        // Execute payout based on outcome
        if (_outcome == 3) {
            _handleDraw(game, _gameId);
        } else {
            _handleWinLoss(game, _gameId, _outcome);
        }
    }

    /**
     * @notice Emergency settlement by admin if relayer and players fail to settle
     * @param _gameId ID of the game to settle
     * @param _outcome Result: 1 = Host wins, 2 = Opponent wins, 3 = Draw
     * @param _deadline Timestamp after which signature is invalid
     * @param _signature EIP-712 signature from GAME_SIGNER_ROLE
     * @dev Only callable by DEFAULT_ADMIN_ROLE as last resort
     */
    function emergencySettle(
        uint256 _gameId, 
        uint8 _outcome, 
        uint256 _deadline, 
        bytes calldata _signature
    ) external nonReentrant onlyRole(DEFAULT_ADMIN_ROLE) {
        Game storage game = games[_gameId];
        
        // Input validation
        if (_outcome < 1 || _outcome > 3) revert InvalidOutcome(_outcome);
        if (block.timestamp > _deadline) revert SignatureExpired(_deadline);
        if (game.state != GameState.PLAYING) revert GameNotPlaying(_gameId);

        // Verify signature
        bytes32 structHash = keccak256(abi.encode(
            GAME_RESULT_TYPEHASH,
            _gameId,
            _outcome,
            _deadline
        ));
        
        bytes32 digest = _hashTypedDataV4(structHash);
        address signer = ECDSA.recover(digest, _signature);
        
        if (!hasRole(GAME_SIGNER_ROLE, signer)) revert InvalidSignature();

        // Mark completed and execute payout
        game.state = GameState.COMPLETED;

        if (_outcome == 3) {
            _handleDraw(game, _gameId);
        } else {
            _handleWinLoss(game, _gameId, _outcome);
        }
    }

    /**
     * @dev Internal function to handle draw payouts
     * @param game Storage pointer to game data
     * @param _gameId Game identifier for event emission
     */
    function _handleDraw(Game storage game, uint256 _gameId) private {
        // 0.25% fee per player (0.5% total on draw)
        uint256 feePerPlayer = (uint256(game.stakeAmount) * 25) / 10000; 
        uint256 refundAmount = uint256(game.stakeAmount) - feePerPlayer;

        accumulatedFees[game.token] += (feePerPlayer * 2);

        // Refund both players
        IERC20(game.token).safeTransfer(game.host, refundAmount);
        IERC20(game.token).safeTransfer(game.opponent, refundAmount);
        
        emit GameDraw(_gameId, game.host, game.opponent, refundAmount, feePerPlayer * 2);
    }

    /**
     * @dev Internal function to handle win/loss payouts
     * @param game Storage pointer to game data
     * @param _gameId Game identifier for event emission
     * @param _outcome 1 for host win, 2 for opponent win
     */
    function _handleWinLoss(Game storage game, uint256 _gameId, uint8 _outcome) private {
        address winner = (_outcome == 1) ? game.host : game.opponent;
        
        // 1% fee on total pot
        uint256 totalPot = uint256(game.stakeAmount) * 2;
        uint256 fee = (totalPot * 100) / 10000; // 1%
        uint256 payout = totalPot - fee;

        accumulatedFees[game.token] += fee;

        // Transfer winnings to winner
        IERC20(game.token).safeTransfer(winner, payout);

        emit GameSettled(_gameId, winner, payout, fee);
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // TIMEOUT PROTECTION
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * @notice Players can reclaim funds if game not settled within 24 hours
     * @param _gameId ID of the timed-out game
     * 
     * @dev ANTI-EXPLOIT: Charges 0.5% fee on timeout to prevent deliberate delays
     * @dev Only players involved in the game can claim timeout
     */
    function claimTimeout(uint256 _gameId) external nonReentrant {
        Game storage game = games[_gameId];
        
        // Authorization: Only players can claim
        if (msg.sender != game.host && msg.sender != game.opponent) {
            revert Unauthorized(msg.sender);
        }
        
        // State validation
        if (game.state != GameState.PLAYING) revert GameNotPlaying(_gameId);
        
        // Timeout check (must be 24+ hours since game started)
        if (block.timestamp < uint256(game.startTime) + GAME_TIMEOUT) {
            revert TimeoutNotReached(
                block.timestamp, 
                uint256(game.startTime) + GAME_TIMEOUT
            );
        }

        // Mark as cancelled
        game.state = GameState.CANCELLED;
        
        // Charge 0.5% fee on timeout (0.25% per player)
        uint256 feePerPlayer = (uint256(game.stakeAmount) * 25) / 10000;
        uint256 refundAmount = uint256(game.stakeAmount) - feePerPlayer;
        
        accumulatedFees[game.token] += (feePerPlayer * 2);
        
        // Refund both players (minus fee)
        IERC20(game.token).safeTransfer(game.host, refundAmount);
        IERC20(game.token).safeTransfer(game.opponent, refundAmount);

        emit GameTimedOut(_gameId, msg.sender, refundAmount, feePerPlayer * 2);
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // ADMIN FUNCTIONS
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * @notice Configure supported tokens and minimum stakes
     * @param _token ERC20 token address
     * @param _status True to whitelist, false to remove
     * @param _minStake Minimum stake amount in token's base units
     */
    function setTokenConfig(
        address _token, 
        bool _status, 
        uint256 _minStake
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (_token == address(0)) revert ZeroAddress();
        
        // If enabling a token, enforce minimum stake requirement
        if (_status && _minStake == 0) {
            revert MinStakeTooLow(_minStake);
        }
        
        isTokenWhitelisted[_token] = _status;
        minStakeAmount[_token] = _minStake;
        
        emit TokenConfigUpdated(_token, _status, _minStake);
    }

    /**
     * @notice Withdraw accumulated platform fees
     * @param _token Token address to withdraw fees for
     */
    function withdrawFees(address _token) external onlyRole(FEE_COLLECTOR_ROLE) nonReentrant {
        uint256 amount = accumulatedFees[_token];
        require(amount > 0, "No fees to withdraw");

        accumulatedFees[_token] = 0;
        
        IERC20(_token).safeTransfer(msg.sender, amount);
        
        emit FeesWithdrawn(_token, msg.sender, amount);
    }

    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // VIEW FUNCTIONS
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * @notice Get complete game information
     * @param _gameId Game identifier
     * @return Full game struct with all details
     */
    function getGame(uint256 _gameId) external view returns (Game memory) {
        return games[_gameId];
    }

    /**
     * @notice Check if a game is private (invite-only)
     * @param _gameId Game identifier
     * @return True if game has a specific allowed opponent
     */
    function isPrivateGame(uint256 _gameId) external view returns (bool) {
        return games[_gameId].allowedOpponent != address(0);
    }

    /**
     * @notice Check if a specific address can join a game
     * @param _gameId Game identifier
     * @param _opponent Address to check
     * @return True if address can join
     */
    function canJoinGame(uint256 _gameId, address _opponent) external view returns (bool) {
        Game storage game = games[_gameId];
        
        // Cannot be in wrong state
        if (game.state != GameState.PENDING) return false;
        
        // Cannot be the host
        if (_opponent == game.host) return false;
        
        // Check private game restriction
        if (game.allowedOpponent != address(0)) {
            return _opponent == game.allowedOpponent;
        }
        
        // Public game - anyone can join
        return true;
    }

    /**
     * @notice Check if a game can be timed out
     * @param _gameId Game identifier
     * @return True if timeout period has elapsed
     */
    function canTimeout(uint256 _gameId) external view returns (bool) {
        Game storage game = games[_gameId];
        if (game.state != GameState.PLAYING) return false;
        return block.timestamp >= uint256(game.startTime) + GAME_TIMEOUT;
    }

    /**
     * @notice Get time remaining until timeout is available
     * @param _gameId Game identifier
     * @return Seconds remaining, or 0 if already available
     */
    function timeUntilTimeout(uint256 _gameId) external view returns (uint256) {
        Game storage game = games[_gameId];
        if (game.state != GameState.PLAYING) return 0;
        
        uint256 timeoutTime = uint256(game.startTime) + GAME_TIMEOUT;
        if (block.timestamp >= timeoutTime) return 0;
        
        return timeoutTime - block.timestamp;
    }
}