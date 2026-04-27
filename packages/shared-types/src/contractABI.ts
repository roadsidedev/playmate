/**
 * CheckersEscrowV4 Contract ABI (Shared)
 * Used by both backend and frontend
 *
 * Includes all functions, events, and custom errors for rich decoding.
 */

export const CHECKERS_ESCROW_V4_ABI = [
  // ── State-changing functions
  {
    type: 'function',
    name: 'createGame',
    stateMutability: 'nonpayable',
    inputs: [
      { name: '_token', type: 'address' },
      { name: '_amount', type: 'uint256' },
      { name: '_allowedOpponent', type: 'address' },
    ],
    outputs: [{ name: 'gameId', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'joinGame',
    stateMutability: 'nonpayable',
    inputs: [{ name: '_gameId', type: 'uint256' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'cancelGame',
    stateMutability: 'nonpayable',
    inputs: [{ name: '_gameId', type: 'uint256' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'emergencyCancel',
    stateMutability: 'nonpayable',
    inputs: [{ name: '_gameId', type: 'uint256' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'settleGame',
    stateMutability: 'nonpayable',
    inputs: [
      { name: '_gameId', type: 'uint256' },
      { name: '_outcome', type: 'uint8' },
      { name: '_deadline', type: 'uint256' },
      { name: '_signature', type: 'bytes' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'emergencySettle',
    stateMutability: 'nonpayable',
    inputs: [
      { name: '_gameId', type: 'uint256' },
      { name: '_outcome', type: 'uint8' },
      { name: '_deadline', type: 'uint256' },
      { name: '_signature', type: 'bytes' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'claimTimeout',
    stateMutability: 'nonpayable',
    inputs: [{ name: '_gameId', type: 'uint256' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'setTokenConfig',
    stateMutability: 'nonpayable',
    inputs: [
      { name: '_token', type: 'address' },
      { name: '_status', type: 'bool' },
      { name: '_minStake', type: 'uint256' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'withdrawFees',
    stateMutability: 'nonpayable',
    inputs: [{ name: '_token', type: 'address' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'pause',
    stateMutability: 'nonpayable',
    inputs: [],
    outputs: [],
  },
  {
    type: 'function',
    name: 'unpause',
    stateMutability: 'nonpayable',
    inputs: [],
    outputs: [],
  },

  // ── View functions
  {
    type: 'function',
    name: 'gameNonce',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'games',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'uint256' }],
    outputs: [
      { name: 'gameId', type: 'uint96' },
      { name: 'stakeAmount', type: 'uint96' },
      { name: 'startTime', type: 'uint32' },
      { name: 'state', type: 'uint8' },
      { name: 'host', type: 'address' },
      { name: 'opponent', type: 'address' },
      { name: 'token', type: 'address' },
      { name: 'allowedOpponent', type: 'address' },
    ],
  },
  {
    type: 'function',
    name: 'getGame',
    stateMutability: 'view',
    inputs: [{ name: '_gameId', type: 'uint256' }],
    outputs: [
      {
        name: '',
        type: 'tuple',
        components: [
          { name: 'gameId', type: 'uint96' },
          { name: 'stakeAmount', type: 'uint96' },
          { name: 'startTime', type: 'uint32' },
          { name: 'state', type: 'uint8' },
          { name: 'host', type: 'address' },
          { name: 'opponent', type: 'address' },
          { name: 'token', type: 'address' },
          { name: 'allowedOpponent', type: 'address' },
        ],
      },
    ],
  },
  {
    type: 'function',
    name: 'isPrivateGame',
    stateMutability: 'view',
    inputs: [{ name: '_gameId', type: 'uint256' }],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'canJoinGame',
    stateMutability: 'view',
    inputs: [
      { name: '_gameId', type: 'uint256' },
      { name: '_opponent', type: 'address' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'canTimeout',
    stateMutability: 'view',
    inputs: [{ name: '_gameId', type: 'uint256' }],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'timeUntilTimeout',
    stateMutability: 'view',
    inputs: [{ name: '_gameId', type: 'uint256' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'isTokenWhitelisted',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'address' }],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'minStakeAmount',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'accumulatedFees',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'hasRole',
    stateMutability: 'view',
    inputs: [
      { name: 'role', type: 'bytes32' },
      { name: 'account', type: 'address' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'GAME_SIGNER_ROLE',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'bytes32' }],
  },
  {
    type: 'function',
    name: 'RELAYER_ROLE',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'bytes32' }],
  },
  {
    type: 'function',
    name: 'FEE_COLLECTOR_ROLE',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'bytes32' }],
  },

  // ── Events
  {
    type: 'event',
    name: 'GameCreated',
    inputs: [
      { name: 'gameId', type: 'uint256', indexed: true },
      { name: 'host', type: 'address', indexed: true },
      { name: 'token', type: 'address', indexed: true },
      { name: 'amount', type: 'uint256', indexed: false },
      { name: 'allowedOpponent', type: 'address', indexed: false },
      { name: 'isPrivate', type: 'bool', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'GameJoined',
    inputs: [
      { name: 'gameId', type: 'uint256', indexed: true },
      { name: 'opponent', type: 'address', indexed: true },
      { name: 'startTime', type: 'uint256', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'GameCancelled',
    inputs: [
      { name: 'gameId', type: 'uint256', indexed: true },
      { name: 'host', type: 'address', indexed: true },
    ],
  },
  {
    type: 'event',
    name: 'GameSettled',
    inputs: [
      { name: 'gameId', type: 'uint256', indexed: true },
      { name: 'winner', type: 'address', indexed: true },
      { name: 'payout', type: 'uint256', indexed: false },
      { name: 'fee', type: 'uint256', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'GameDraw',
    inputs: [
      { name: 'gameId', type: 'uint256', indexed: true },
      { name: 'playerA', type: 'address', indexed: true },
      { name: 'playerB', type: 'address', indexed: true },
      { name: 'refundPerPlayer', type: 'uint256', indexed: false },
      { name: 'totalFee', type: 'uint256', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'GameTimedOut',
    inputs: [
      { name: 'gameId', type: 'uint256', indexed: true },
      { name: 'claimant', type: 'address', indexed: true },
      { name: 'refundPerPlayer', type: 'uint256', indexed: false },
      { name: 'totalFee', type: 'uint256', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'FeesWithdrawn',
    inputs: [
      { name: 'token', type: 'address', indexed: true },
      { name: 'recipient', type: 'address', indexed: true },
      { name: 'amount', type: 'uint256', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'TokenConfigUpdated',
    inputs: [
      { name: 'token', type: 'address', indexed: true },
      { name: 'status', type: 'bool', indexed: false },
      { name: 'minStake', type: 'uint256', indexed: false },
    ],
  },

  // ── Custom Errors
  {
    type: 'error',
    name: 'ZeroAddress',
    inputs: [],
  },
  {
    type: 'error',
    name: 'InvalidStake',
    inputs: [
      { name: 'sent', type: 'uint256' },
      { name: 'required', type: 'uint256' },
    ],
  },
  {
    type: 'error',
    name: 'TokenNotSupported',
    inputs: [{ name: 'token', type: 'address' }],
  },
  {
    type: 'error',
    name: 'GameNotPending',
    inputs: [{ name: 'gameId', type: 'uint256' }],
  },
  {
    type: 'error',
    name: 'GameNotPlaying',
    inputs: [{ name: 'gameId', type: 'uint256' }],
  },
  {
    type: 'error',
    name: 'Unauthorized',
    inputs: [{ name: 'caller', type: 'address' }],
  },
  {
    type: 'error',
    name: 'InvalidOpponent',
    inputs: [],
  },
  {
    type: 'error',
    name: 'NotAllowedOpponent',
    inputs: [
      { name: 'attempted', type: 'address' },
      { name: 'required', type: 'address' },
    ],
  },
  {
    type: 'error',
    name: 'CannotJoinOwnGame',
    inputs: [],
  },
  {
    type: 'error',
    name: 'InvalidOutcome',
    inputs: [{ name: 'outcome', type: 'uint8' }],
  },
  {
    type: 'error',
    name: 'SignatureExpired',
    inputs: [{ name: 'deadline', type: 'uint256' }],
  },
  {
    type: 'error',
    name: 'InvalidSignature',
    inputs: [],
  },
  {
    type: 'error',
    name: 'TimeoutNotReached',
    inputs: [
      { name: 'currentTime', type: 'uint256' },
      { name: 'requiredTime', type: 'uint256' },
    ],
  },
  {
    type: 'error',
    name: 'DeadlineTooShort',
    inputs: [
      { name: 'deadline', type: 'uint256' },
      { name: 'minimum', type: 'uint256' },
    ],
  },
  {
    type: 'error',
    name: 'MinStakeTooLow',
    inputs: [{ name: 'minStake', type: 'uint256' }],
  },
  {
    type: 'error',
    name: 'AccessControlUnauthorizedAccount',
    inputs: [
      { name: 'account', type: 'address' },
      { name: 'neededRole', type: 'bytes32' },
    ],
  },
] as const;

/**
 * TournamentVault ABI — specific functions needed for prize claiming and emergency refunds.
 */
export const TOURNAMENT_VAULT_ABI = [
  {
    type: 'function',
    name: 'claimPrize',
    stateMutability: 'nonpayable',
    inputs: [],
    outputs: [],
  },
  {
    type: 'function',
    name: 'emergencyRefund',
    stateMutability: 'nonpayable',
    inputs: [],
    outputs: [],
  },
  {
    type: 'function',
    name: 'canEmergencyRefund',
    stateMutability: 'view',
    inputs: [{ name: 'player', type: 'address' }],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'claimableAmount',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'playerDeposit',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'isFinalized',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'createdAt',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'paymentToken',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'timeUntilEmergencyRefund',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'hasClaimed',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'address' }],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'hasEmergencyRefund',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'address' }],
    outputs: [{ name: '', type: 'bool' }],
  },
] as const;

// Game state enum (matches contract)
export enum GameState {
  NON_EXISTENT = 0,
  PENDING = 1,
  PLAYING = 2,
  COMPLETED = 3,
  CANCELLED = 4,
}

// Game outcome enum (matches contract)
export enum GameOutcome {
  HOST_WINS = 1,
  OPPONENT_WINS = 2,
  DRAW = 3,
}

// ============================================================
// TOURNAMENT CONTRACT ABIs (Shared)
// ============================================================

/**
 * USDC Token Configuration
 * Base network USDC uses 6 decimals
 */
export const USDC_DECIMALS = 6;
export const USDC_MULTIPLIER = 10 ** USDC_DECIMALS; // 1_000_000

/**
 * Tournament State Enum (matches SwissTournamentFixed.sol)
 */
export enum TournamentState {
  Registration = 0,
  Active = 1,
  Completed = 2,
  Cancelled = 3,
}

/**
 * Match Result Enum (matches contract)
 */
export enum MatchResult {
  Pending = 0,
  PlayerAWins = 1,
  PlayerBWins = 2,
  Draw = 3,
}

/**
 * Swiss Tournament - getTournamentInfo() ABI
 */
export const SWISS_TOURNAMENT_INFO_ABI = [
  {
    inputs: [],
    name: 'getTournamentInfo',
    outputs: [
      { name: 'name', type: 'string' },
      { name: 'tournamentState', type: 'uint8' },
      { name: 'registeredCount', type: 'uint256' },
      { name: 'round', type: 'uint256' },
      { name: 'vaultAddress', type: 'address' },
    ],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

/**
 * Swiss Tournament - config() ABI
 */
export const SWISS_TOURNAMENT_CONFIG_ABI = [
  {
    inputs: [],
    name: 'config',
    outputs: [
      { name: 'tournamentType', type: 'uint8' },
      { name: 'name', type: 'string' },
      { name: 'description', type: 'string' },
      { name: 'maxPlayers', type: 'uint256' },
      { name: 'registrationMode', type: 'uint8' },
      { name: 'entryFee', type: 'uint256' },
      { name: 'startTime', type: 'uint256' },
      { name: 'endTime', type: 'uint256' },
      { name: 'host', type: 'address' },
      { name: 'gameAddress', type: 'address' },
      { name: 'seedingMode', type: 'uint8' },
      { name: 'passcodeHash', type: 'bytes32' },
      { name: 'autoStart', type: 'bool' },
      { name: 'minPlayers', type: 'uint256' },
      { name: 'bracketSize', type: 'uint256' },
    ],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

/**
 * Tournament Factory - createTournament() ABI
 */
export const TOURNAMENT_FACTORY_ABI = [
  {
    type: 'function',
    name: 'createTournament',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'tournamentType', type: 'uint8' },
      {
        name: 'config',
        type: 'tuple',
        components: [
          { name: 'tournamentType', type: 'uint8' },
          { name: 'name', type: 'string' },
          { name: 'description', type: 'string' },
          { name: 'maxPlayers', type: 'uint256' },
          { name: 'registrationMode', type: 'uint8' },
          { name: 'entryFee', type: 'uint256' },
          { name: 'startTime', type: 'uint256' },
          { name: 'endTime', type: 'uint256' },
          { name: 'host', type: 'address' },
          { name: 'gameAddress', type: 'address' },
          { name: 'seedingMode', type: 'uint8' },
          { name: 'whitelist', type: 'address[]' },
          { name: 'passcodeHash', type: 'bytes32' },
          {
            name: 'prizes',
            type: 'tuple',
            components: [
              { name: 'first', type: 'uint256' },
              { name: 'second', type: 'uint256' },
              { name: 'third', type: 'uint256' },
              { name: 'rebatePercent', type: 'uint256' },
              { name: 'platformFee', type: 'uint256' },
            ],
          },
          { name: 'autoStart', type: 'bool' },
          { name: 'minPlayers', type: 'uint256' },
          { name: 'seedList', type: 'address[]' },
          { name: 'bracketSize', type: 'uint256' },
        ],
      },
    ],
    outputs: [{ name: 'tournament', type: 'address' }],
  },
  {
    type: 'event',
    name: 'TournamentCreated',
    inputs: [
      { name: 'tournamentAddress', type: 'address', indexed: true },
      { name: 'tournamentId', type: 'uint256', indexed: true },
      { name: 'creator', type: 'address', indexed: true },
      { name: 'tournamentType', type: 'uint8', indexed: false },
    ],
  },
] as const;

/**
 * Swiss Tournament - registerPlayer() ABIs
 */
export const SWISS_TOURNAMENT_REGISTER_ABI = [
  {
    type: 'function',
    name: 'registerPlayer',
    stateMutability: 'nonpayable',
    inputs: [],
    outputs: [],
  },
  {
    type: 'function',
    name: 'registerPlayer',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'passcode', type: 'bytes32' }],
    outputs: [],
  },
] as const;

/**
 * Swiss Tournament - postMatchResult() ABI
 */
export const SWISS_TOURNAMENT_MATCH_ABI = [
  {
    type: 'function',
    name: 'postMatchResult',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'matchIndex', type: 'uint256' },
      { name: 'result', type: 'uint8' },
      { name: 'nonce', type: 'uint256' },
      { name: 'deadline', type: 'uint256' },
      { name: 'signature', type: 'bytes' },
    ],
    outputs: [],
  },
] as const;

/**
 * PokerEscrowV1 ABI
 * Multi-player escrow for peer-to-peer poker (2–9 players).
 */
export const POKER_ESCROW_V1_ABI = [
  {
    type: 'function',
    name: 'createTable',
    stateMutability: 'nonpayable',
    inputs: [
      { name: '_token', type: 'address' },
      { name: '_buyIn', type: 'uint256' },
      { name: '_maxPlayers', type: 'uint8' },
      { name: '_variant', type: 'uint8' },
    ],
    outputs: [{ name: 'gameId', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'joinTable',
    stateMutability: 'nonpayable',
    inputs: [{ name: '_gameId', type: 'uint256' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'startGame',
    stateMutability: 'nonpayable',
    inputs: [{ name: '_gameId', type: 'uint256' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'cancelTable',
    stateMutability: 'nonpayable',
    inputs: [{ name: '_gameId', type: 'uint256' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'settleGame',
    stateMutability: 'nonpayable',
    inputs: [
      { name: '_gameId', type: 'uint256' },
      { name: '_recipients', type: 'address[]' },
      { name: '_amounts', type: 'uint256[]' },
      { name: '_deadline', type: 'uint256' },
      { name: '_signature', type: 'bytes' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'claimTimeout',
    stateMutability: 'nonpayable',
    inputs: [{ name: '_gameId', type: 'uint256' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'getGame',
    stateMutability: 'view',
    inputs: [{ name: '_gameId', type: 'uint256' }],
    outputs: [
      {
        name: '',
        type: 'tuple',
        components: [
          { name: 'gameId', type: 'uint96' },
          { name: 'buyInAmount', type: 'uint96' },
          { name: 'startTime', type: 'uint32' },
          { name: 'maxPlayers', type: 'uint8' },
          { name: 'playerCount', type: 'uint8' },
          { name: 'variant', type: 'uint8' },
          { name: 'state', type: 'uint8' },
          { name: 'token', type: 'address' },
          { name: 'host', type: 'address' },
        ],
      },
    ],
  },
  {
    type: 'function',
    name: 'getPlayers',
    stateMutability: 'view',
    inputs: [{ name: '_gameId', type: 'uint256' }],
    outputs: [{ name: '', type: 'address[]' }],
  },
  {
    type: 'function',
    name: 'getTotalPot',
    stateMutability: 'view',
    inputs: [{ name: '_gameId', type: 'uint256' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'gameNonce',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'isPlayerInGame',
    stateMutability: 'view',
    inputs: [
      { name: '_gameId', type: 'uint256' },
      { name: '_player', type: 'address' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'canTimeout',
    stateMutability: 'view',
    inputs: [{ name: '_gameId', type: 'uint256' }],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'timeUntilTimeout',
    stateMutability: 'view',
    inputs: [{ name: '_gameId', type: 'uint256' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'claimRefund',
    stateMutability: 'nonpayable',
    inputs: [{ name: '_gameId', type: 'uint256' }],
    outputs: [],
  },
  // Events
  {
    type: 'event',
    name: 'TableCreated',
    inputs: [
      { name: 'gameId', type: 'uint256', indexed: true },
      { name: 'host', type: 'address', indexed: true },
      { name: 'maxPlayers', type: 'uint8', indexed: false },
      { name: 'variant', type: 'uint8', indexed: false },
      { name: 'token', type: 'address', indexed: false },
      { name: 'buyIn', type: 'uint96', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'PlayerJoined',
    inputs: [
      { name: 'gameId', type: 'uint256', indexed: true },
      { name: 'player', type: 'address', indexed: true },
      { name: 'seatIndex', type: 'uint8', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'TableStarted',
    inputs: [
      { name: 'gameId', type: 'uint256', indexed: true },
      { name: 'playerCount', type: 'uint8', indexed: false },
      { name: 'startTime', type: 'uint32', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'TableSettled',
    inputs: [
      { name: 'gameId', type: 'uint256', indexed: true },
      { name: 'recipients', type: 'address[]', indexed: false },
      { name: 'amounts', type: 'uint256[]', indexed: false },
      { name: 'fee', type: 'uint256', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'TableCancelled',
    inputs: [{ name: 'gameId', type: 'uint256', indexed: true }],
  },
  {
    type: 'event',
    name: 'RefundPending',
    inputs: [
      { name: 'gameId', type: 'uint256', indexed: true },
      { name: 'player', type: 'address', indexed: true },
      { name: 'amount', type: 'uint256', indexed: false },
    ],
  },
] as const;
