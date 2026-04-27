// Export contract ABI
export * from './contractABI';

// Enums
export enum GameStatus {
  WAITING = 'waiting',
  MATCHED = 'matched',
  PLAYING = 'playing',
  PAUSED = 'paused',
  COMPLETED = 'completed',
  DISPUTED = 'disputed',
  CANCELLED = 'cancelled'
}

// Game type to distinguish between checkers, chess, and poker
export enum GameType {
  CHECKERS = 'checkers',
  CHESS = 'chess',
  POKER = 'poker'
}

export enum RuleType {
  // Checkers variants
  AMERICAN = 'american',
  INTERNATIONAL = 'international',
  FRENCH = 'french',
  BRAZILIAN = 'brazilian',
  TURKISH = 'turkish',
  RUSSIAN = 'russian',
  // Chess variant
  CHESS_STANDARD = 'chess_standard',
  // Poker variants
  TEXAS_HOLDEM = 'texas_holdem',
  OMAHA = 'omaha',
  SEVEN_CARD_STUD = 'seven_card_stud'
}

// Poker-specific enums

export enum PokerBettingLimit {
  NO_LIMIT  = 'no_limit',
  POT_LIMIT = 'pot_limit',
  FIXED_LIMIT = 'fixed_limit'
}

export enum PokerPhase {
  WAITING   = 'waiting',    // Table open, players joining
  PRE_FLOP  = 'pre_flop',   // Hole cards dealt, first betting round
  FLOP      = 'flop',       // 3 community cards, second betting round
  TURN      = 'turn',       // 4th community card, third betting round
  RIVER     = 'river',      // 5th community card, final betting round
  SHOWDOWN  = 'showdown'    // Cards revealed, winner determined
}

export enum PokerHandRank {
  HIGH_CARD       = 1,
  ONE_PAIR        = 2,
  TWO_PAIR        = 3,
  THREE_OF_A_KIND = 4,
  STRAIGHT        = 5,
  FLUSH           = 6,
  FULL_HOUSE      = 7,
  FOUR_OF_A_KIND  = 8,
  STRAIGHT_FLUSH  = 9,
  ROYAL_FLUSH     = 10
}

export enum PokerAction {
  FOLD  = 'fold',
  CHECK = 'check',
  CALL  = 'call',
  RAISE = 'raise',
  ALL_IN = 'all_in'
}

// Checkers piece types
export enum PieceType {
  REGULAR = 'regular',
  KING = 'king'
}

// Chess piece types
export enum ChessPieceType {
  PAWN = 'pawn',
  ROOK = 'rook',
  KNIGHT = 'knight',
  BISHOP = 'bishop',
  QUEEN = 'queen',
  KING = 'king'
}

export enum PlayerColor {
  RED = 'red',
  BLACK = 'black',
  // Chess uses WHITE/BLACK but we map to RED/BLACK for consistency
  WHITE = 'red' // Alias for chess
}

// Chess game end reasons
export enum ChessEndReason {
  CHECKMATE = 'checkmate',
  STALEMATE = 'stalemate',
  RESIGNATION = 'resignation',
  TIMEOUT = 'timeout',
  DRAW_AGREEMENT = 'draw_agreement',
  THREEFOLD_REPETITION = 'threefold_repetition',
  FIFTY_MOVE_RULE = 'fifty_move_rule',
  INSUFFICIENT_MATERIAL = 'insufficient_material'
}

export enum TransactionType {
  DEPOSIT = 'deposit',
  PAYOUT = 'payout',
  REFUND = 'refund',
  FEE = 'fee'
}

export enum MatchmakingType {
  AUTO = 'auto',
  INVITE = 'invite'
}

export enum GameMode {
  COMPETITIVE = 'competitive',
  FREE_PLAY = 'free_play'
}

export enum AIDifficulty {
  EASY = 'easy',
  MEDIUM = 'medium',
  HARD = 'hard'
}

// User Types
export interface User {
  id: string;
  farcaster_id: string;
  wallet_address: string;
  total_games: number;
  total_wins: number;
  total_earned: string; // Using string for BigInt compatibility
  created_at: Date;
  updated_at: Date;
}

export interface UserStats {
  total_games: number;
  total_wins: number;
  total_losses: number;
  total_earned: string;
  total_staked: string;
  win_rate: number;
}

// Game Types
export interface Game {
  id: string;
  rule_type: RuleType;
  game_type: GameType; // Derived from rule_type
  stake: string; // Using string for BigInt compatibility
  status: GameStatus;
  player1_id: string;
  player2_id: string | null;
  winner_id: string | null;
  current_turn: PlayerColor;
  board_state: BoardState | ChessBoardState | PokerBoardState; // Union type for all games
  active_capture_position: Position | null;
  must_continue_capture: boolean;
  contract_game_id: string | null;
  invite_code: string | null;
  matchmaking_type: MatchmakingType;
  game_mode: GameMode;
  ai_difficulty: AIDifficulty | null;
  paused_by: string | null;
  paused_at: Date | null;
  draw_offered_by: string | null;
  draw_offered_at: Date | null;
  created_at: Date;
  started_at: Date | null;
  ended_at: Date | null;
  // Chess-specific fields
  chess_end_reason?: ChessEndReason | null;
  last_move?: Move | ChessMove | null;
  // Poker-specific fields
  max_players?: number | null;
  poker_phase?: PokerPhase | null;
  betting_limit?: PokerBettingLimit | null;
  community_cards?: PokerCard[] | null;
  side_pots?: PokerSidePot[] | null;
}

// Helper function to determine game type from rule type
export function getGameTypeFromRule(ruleType: RuleType): GameType {
  if (ruleType === RuleType.CHESS_STANDARD) return GameType.CHESS;
  if (
    ruleType === RuleType.TEXAS_HOLDEM ||
    ruleType === RuleType.OMAHA ||
    ruleType === RuleType.SEVEN_CARD_STUD
  ) return GameType.POKER;
  return GameType.CHECKERS;
}

export function isChessGame(game: Game): boolean {
  return game.rule_type === RuleType.CHESS_STANDARD;
}

export function isPokerGame(game: Game): boolean {
  return getGameTypeFromRule(game.rule_type) === GameType.POKER;
}

// Helper function to check if board state is chess
export function isChessBoardState(board: BoardState | ChessBoardState): board is ChessBoardState {
  return 'castlingRights' in board;
}

export function isPokerBoardState(
  board: BoardState | ChessBoardState | PokerBoardState
): board is PokerBoardState {
  return 'phase' in board && 'community_cards' in board;
}

export interface CreateGameRequest {
  rule_type: RuleType;
  stake: string;
  matchmaking_type: MatchmakingType;
  game_mode?: GameMode;
  ai_difficulty?: AIDifficulty;
  contract_game_id?: string; // On-chain game ID from CheckersEscrowV4 or PokerEscrowV1
  allowed_opponent?: string | null; // Wallet address for private games
  // Poker-specific
  max_players?: number;          // 2–9; required when rule_type is a poker variant
  betting_limit?: PokerBettingLimit;
}

export interface JoinGameRequest {
  game_id?: string;
  invite_code?: string;
  rule_type?: RuleType;
  stake?: string;
  contract_game_id?: string;
  transaction_hash?: string;
}

// Board Types
export interface Position {
  row: number;
  col: number;
}

export interface Piece {
  color: PlayerColor;
  type: PieceType;
  position: Position;
}

export interface BoardState {
  pieces: Piece[];
  boardSize: number;
}

export interface Move {
  from: Position;
  to: Position;
  captures?: Position[]; // Captured piece positions
}

// Chess-specific piece interface
export interface ChessPiece {
  color: PlayerColor;
  type: ChessPieceType;
  position: Position;
  hasMoved?: boolean; // For castling and pawn first move
}

// Chess-specific board state
export interface ChessBoardState {
  pieces: ChessPiece[];
  boardSize: 8;
  enPassantTarget?: Position | null; // Square that can be captured en passant
  castlingRights: {
    whiteKingSide: boolean;
    whiteQueenSide: boolean;
    blackKingSide: boolean;
    blackQueenSide: boolean;
  };
  halfMoveClock: number; // For 50-move rule
  fullMoveNumber: number;
  positionHistory?: string[]; // FEN positions for threefold repetition
}

// Chess-specific move with additional metadata
export interface ChessMove extends Move {
  piece: ChessPieceType;
  promotion?: ChessPieceType; // For pawn promotion
  isCastling?: 'kingside' | 'queenside';
  isEnPassant?: boolean;
  isCheck?: boolean;
  isCheckmate?: boolean;
  notation?: string; // Standard algebraic notation (e.g., "Nf3", "O-O")
}

export interface MoveData {
  id: string;
  game_id: string;
  move_sequence: number;
  player_color: PlayerColor;
  move: Move;
  board_state_after: BoardState;
  timestamp: Date;
  // Server-authoritative turn state — required so the frontend never has to guess
  current_turn: PlayerColor;
  active_capture_position: Position | null;
}

export interface ValidMove {
  move: Move;
  isValid: boolean;
  reason?: string;
}

// Rule Configuration
export interface RuleConfig {
  name: string;
  ruleType: RuleType;
  boardSize: number;
  rows: number;
  mandatoryCapture: boolean;
  mandatoryMaximumCapture: boolean; // If true, must choose longest capture sequence
  flyingKings: boolean;
  backwardCapture: boolean;
  captureWithKing: boolean;
  multipleCaptures: boolean;
  menCaptureBackward: boolean;
  allowOrthogonalMovement: boolean; // If true, pieces can move horizontally and vertically (Turkish-style)
}

// Transaction Types
export interface Transaction {
  id: string;
  game_id: string;
  user_id: string;
  tx_hash: string;
  type: TransactionType;
  amount: string;
  status: 'pending' | 'confirmed' | 'failed';
  created_at: Date;
  confirmed_at: Date | null;
}

// Leaderboard Types
export interface LeaderboardEntry {
  user_id: string;
  wallet_address: string;
  farcaster_id: string;
  total_earned: string;
  total_wins: number;
  total_games: number;
  rank: number;
  updated_at: Date;
}

// WebSocket Event Types
export interface SessionPayload {
  userId: string;
  walletAddress: string;
  farcasterId: string | null;
}

export interface ServerToClientEvents {
  game_created: (game: Game) => void;
  game_matched: (game: Game) => void;
  game_started: (game: Game) => void;
  game_joined: (game: Game) => void;
  game_updated: (game: Game) => void;
  move_made: (move: MoveData) => void;
  invalid_move: (reason: string) => void;
  move_failed: (data: { game_id: string; reason: string }) => void;
  game_ended: (game: Game) => void;
  game_paused: (game: Game) => void;
  game_resumed: (game: Game) => void;
  draw_offered: (data: { game_id: string; offered_by: string }) => void;
  draw_accepted: (game: Game) => void;
  draw_declined: (data: { game_id: string }) => void;
  rematch_requested: (data: { game_id: string; requested_by: string; rule_type: RuleType; stake: string }) => void;
  rematch_accepted: (game: Game) => void;
  rematch_declined: (data: { game_id: string }) => void;
  active_games_snapshot: (payload: { games: Game[] }) => void;
  player_disconnected: (playerId: string) => void;
  player_reconnected: (playerId: string) => void;
  chat_message: (message: { id: string; sender_id: string; sender_name: string; message: string; timestamp: number }) => void;
  session: (session: SessionPayload) => void;
  error: (error: ErrorResponse) => void;
  game_settled_automatically: (data: { success: boolean; txHash?: string; error?: string }) => void;
  game_cancelled: (data: { game_id: string; contract_game_id: string; tx_hash?: string; refund_error?: string; reason: string }) => void;
  join_game_on_chain_required: (data: { game_id: string; contract_game_id: string; stake_usdc: number }) => void;
  // Poker events
  poker_action_applied: (data: { game_id: string; board_state: PokerBoardState; last_action: PokerActionData }) => void;
  poker_phase_changed: (data: { game_id: string; phase: PokerPhase; community_cards: PokerCard[] }) => void;
  poker_showdown: (data: { game_id: string; board_state: PokerBoardState; winners: Array<{ player_id: string; amount: string }> }) => void;
  // Tournament events
  tournament_match_timer_update: (data: { matchId: string; timeRemainingMs: number; timeRemainingSeconds: number }) => void;
  tournament_move_made: (data: { matchId: string; move: ChessMove; playerColor: PlayerColor; gameState: any }) => void;
  tournament_invalid_move: (data: { matchId: string; reason: string }) => void;
  tournament_match_completed: (data: { matchId: string; winner: PlayerColor }) => void;
  tournament_match_timeout: (data: { matchId: string; timedOutPlayer: PlayerColor; winner: PlayerColor }) => void;
}

export interface ClientToServerEvents {
  create_game: (data: CreateGameRequest, callback?: (response: { success: boolean; data?: Game; error?: string }) => void) => void;
  join_game: (data: JoinGameRequest) => void;
  make_move: (data: { game_id: string; move: Move }) => void;
  pause_game: (data: { game_id: string }) => void;
  resume_game: (data: { game_id: string }) => void;
  offer_draw: (data: { game_id: string }) => void;
  accept_draw: (data: { game_id: string }) => void;
  decline_draw: (data: { game_id: string }) => void;
  request_rematch: (data: { game_id: string }) => void;
  accept_rematch: (data: { game_id: string }) => void;
  decline_rematch: (data: { game_id: string }) => void;
  leave_game: (data: { game_id: string }) => void;
  forfeit_game: (data: { game_id: string }) => void;
  chat_message: (data: { game_id: string; message: string }) => void;
  game_created_on_chain: (data: { game_id: string; tx_hash: string; contract_game_id: string }) => void;
  game_joined_on_chain: (data: { game_id: string; tx_hash: string; contract_game_id: string }) => void;
  poker_table_started_on_chain: (data: { game_id: string; tx_hash: string; contract_game_id: string }) => void;
  // Tournament events
  join_tournament: (data: { tournamentId: string }) => void;
  leave_tournament: (data: { tournamentId: string }) => void;
  join_tournament_match: (data: { matchId: string }) => void;
  leave_tournament_match: (data: { matchId: string }) => void;
  request_match_timer: (data: { matchId: string }) => void;
  tournament_make_move: (data: { matchId: string; move: ChessMove }) => void;
  verify_wallet: (data: { privy_access_token?: string }, callback?: (res: { verified: boolean }) => void) => void;
}

// API Response Types
export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: ErrorResponse;
}

export interface ErrorResponse {
  code: string;
  message: string;
  details?: any;
}

// Smart Contract Types
export interface ContractGameData {
  gameId: string;
  player1: string;
  player2: string;
  stake: string;
  ruleSet: string;
  status: number; // 0=waiting, 1=active, 2=completed, 3=cancelled
  winner: string;
}

export interface WinnerSignature {
  gameId: string;
  winner: string;
  signature: string;
  timestamp: number;
}

// Dashboard Types
export interface DashboardData {
  user: User;
  stats: UserStats;
  recentGames: Game[];
  activeGames: Game[];
}

// ==========================================
// POKER TYPES
// ==========================================

export interface PokerCard {
  rank: '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K' | 'A';
  suit: 'spades' | 'hearts' | 'diamonds' | 'clubs';
}

export interface PokerPlayerState {
  player_id: string;
  seat_index: number;
  stack: string;         // Chips remaining (BigInt as string)
  bet: string;           // Amount bet in the current round only
  has_folded: boolean;
  is_all_in: boolean;
  has_acted: boolean;    // Whether player has voluntarily acted in the current round
  hole_cards?: PokerCard[]; // Visible only to that player; all revealed at showdown
}

export interface PokerSidePot {
  amount: string;        // BigInt as string
  eligible_players: string[]; // player_ids eligible to win this pot
}

export interface PokerBoardState {
  phase: PokerPhase;
  rule_type: string;              // RuleType string (texas_holdem | omaha | seven_card_stud)
  community_cards: PokerCard[];   // 0–5 cards depending on phase
  pot: string;                    // Accumulated pot from completed rounds (BigInt as string)
  side_pots: PokerSidePot[];
  current_bet: string;            // Highest bet in the active round
  players: PokerPlayerState[];
  dealer_seat: number;
  small_blind_seat: number;
  big_blind_seat: number;
  small_blind: string;            // Blind amount (BigInt as string)
  big_blind: string;              // Blind amount (BigInt as string)
  active_seat: number;            // Seat index whose turn it is (-1 when no action needed)
  betting_limit: PokerBettingLimit;
  deck?: PokerCard[];             // Remaining deck — server-side only, stripped before broadcast
}

export interface PokerActionData {
  game_id: string;
  player_id: string;
  action: PokerAction;
  amount?: string; // Required for RAISE; BigInt as string
}

// Payout entry used by backend when signing settlement
export interface PokerPayoutEntry {
  recipient: string; // wallet address
  amount: string;    // gross payout in token base units (BigInt as string)
}

// ==========================================
// TOURNAMENT TYPES (CHTG Overhaul)
// ==========================================

export enum TournamentType {
  SWISS = 0,
  SINGLE_ELIMINATION = 1
}

export enum RegistrationMode {
  FREE = 0,
  PAID = 1
}

export enum TournamentStatus {
  REGISTRATION = 'registration',
  ACTIVE = 'active',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled'
}

export interface PrizeDistribution {
  firstPlaceBps: number;
  secondPlaceBps: number;
  thirdPlaceBps: number;
  fourthPlaceBps: number;
  platformFeeBps: number;
}

export interface CreateTournamentParams {
  name: string;
  description: string;
  gameType: GameType; // 'checkers' or 'chess'
  tournamentType: TournamentType;
  registrationMode: RegistrationMode;
  maxPlayers: number;
  entryFee: string; // In ETH/USDC (wei or appropriate unit string)
  startTime: number; // Unix timestamp
  endTime: number; // Unix timestamp
  autoStart: boolean;
  minPlayers: number;
  bracketSize: number;
  prizes: PrizeDistribution;
  whitelist?: string[];
  passcodeHash?: string; // bytes32 hex string
}

export interface TournamentContractConfig {
  tournamentType: number;
  name: string;
  description: string;
  maxPlayers: bigint;
  registrationMode: number;
  entryFee: bigint;
  startTime: bigint;
  endTime: bigint;
  host: string;
  gameAddress: string;
  seedingMode: number;
  whitelist: string[];
  passcodeHash: string;
  prizes: {
    firstPlaceBps: bigint;
    secondPlaceBps: bigint;
    thirdPlaceBps: bigint;
    fourthPlaceBps: bigint;
    platformFeeBps: bigint;
  };
  autoStart: boolean;
  minPlayers: bigint;
  seedList: string[];
  bracketSize: bigint;
}
