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

export enum RuleType {
  AMERICAN = 'american',
  INTERNATIONAL = 'international',
  FRENCH = 'french',
  BRAZILIAN = 'brazilian',
  TURKISH = 'turkish',
  RUSSIAN = 'russian'
}

export enum PieceType {
  REGULAR = 'regular',
  KING = 'king'
}

export enum PlayerColor {
  RED = 'red',
  BLACK = 'black'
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
  stake: string; // Using string for BigInt compatibility
  status: GameStatus;
  player1_id: string;
  player2_id: string | null;
  winner_id: string | null;
  current_turn: PlayerColor;
  board_state: BoardState;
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
}

export interface CreateGameRequest {
  rule_type: RuleType;
  stake: string;
  matchmaking_type: MatchmakingType;
  game_mode?: GameMode;
  ai_difficulty?: AIDifficulty;
}

export interface JoinGameRequest {
  game_id?: string;
  invite_code?: string;
  rule_type?: RuleType;
  stake?: string;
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

export interface MoveData {
  id: string;
  game_id: string;
  move_sequence: number;
  player_color: PlayerColor;
  move: Move;
  board_state_after: BoardState;
  timestamp: Date;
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
  game_ended: (game: Game) => void;
  game_paused: (game: Game) => void;
  game_resumed: (game: Game) => void;
  draw_offered: (data: { game_id: string; offered_by: string }) => void;
  draw_accepted: (game: Game) => void;
  draw_declined: (data: { game_id: string }) => void;
  active_games_snapshot: (payload: { games: Game[] }) => void;
  player_disconnected: (playerId: string) => void;
  player_reconnected: (playerId: string) => void;
  chat_message: (message: { id: string; sender_id: string; sender_name: string; message: string; timestamp: number }) => void;
  session: (session: SessionPayload) => void;
  error: (error: ErrorResponse) => void;
}

export interface ClientToServerEvents {
  create_game: (data: CreateGameRequest) => void;
  join_game: (data: JoinGameRequest) => void;
  make_move: (data: { game_id: string; move: Move }) => void;
  pause_game: (data: { game_id: string }) => void;
  resume_game: (data: { game_id: string }) => void;
  offer_draw: (data: { game_id: string }) => void;
  accept_draw: (data: { game_id: string }) => void;
  decline_draw: (data: { game_id: string }) => void;
  leave_game: (data: { game_id: string }) => void;
  forfeit_game: (data: { game_id: string }) => void;
  chat_message: (data: { game_id: string; message: string }) => void;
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
