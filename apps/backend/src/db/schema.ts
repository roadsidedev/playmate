import { pgTable, uuid, varchar, bigint, integer, timestamp, json, text, pgEnum, index, uniqueIndex, boolean } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";

// Enums
export const gameStatusEnum = pgEnum("game_status", [
  "waiting",
  "matched",
  "playing",
  "paused",
  "completed",
  "disputed",
  "cancelled",
]);

export const ruleTypeEnum = pgEnum("rule_type", [
  "american",
  "international",
  "french",
  "brazilian",
  "turkish",
  "russian",
  "chess_standard",
  // Poker variants
  "texas_holdem",
  "omaha",
  "seven_card_stud",
]);

export const gameTypeEnum = pgEnum("game_type", ["checkers", "chess", "poker"]);

// ── Poker-specific enums ──────────────────────────────────────────────────────

export const pokerPhaseEnum = pgEnum("poker_phase", [
  "waiting",
  "pre_flop",
  "flop",
  "turn",
  "river",
  "showdown",
]);

export const pokerBettingLimitEnum = pgEnum("poker_betting_limit", [
  "no_limit",
  "pot_limit",
  "fixed_limit",
]);

export const pokerActionTypeEnum = pgEnum("poker_action_type", [
  "fold",
  "check",
  "call",
  "raise",
  "all_in",
]);

export const playerColorEnum = pgEnum("player_color", ["red", "black"]);

export const transactionTypeEnum = pgEnum("transaction_type", [
  "deposit",
  "payout",
  "refund",
  "fee",
]);

export const transactionStatusEnum = pgEnum("transaction_status", [
  "pending",
  "confirmed",
  "failed",
]);

export const matchmakingTypeEnum = pgEnum("matchmaking_type", ["auto", "invite"]);

export const gameModeEnum = pgEnum("game_mode", ["competitive", "free_play"]);

export const aiDifficultyEnum = pgEnum("ai_difficulty", ["easy", "medium", "hard"]);

export const tournamentStatusEnum = pgEnum("tournament_status", [
  "registration",
  "running",
  "finalized",
  "completed",
  "cancelled",
  "emergency",
]);

export const matchResultEnum = pgEnum("match_result", [
  "pending",
  "player_a_wins",
  "player_b_wins",
  "draw",
]);

export const evidenceTypeEnum = pgEnum("evidence_type", [
  "move_log",
  "timeout_proof",
  "video_recording",
  "screenshot",
  "dispute_evidence",
]);

// Tables

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  farcaster_id: varchar("farcaster_id", { length: 255 }).unique(),
  wallet_address: varchar("wallet_address", { length: 42 }).notNull().unique(),
  username: varchar("username", { length: 255 }),
  display_name: varchar("display_name", { length: 255 }),
  pfp_url: text("pfp_url"),
  total_games: integer("total_games").default(0).notNull(),
  total_wins: integer("total_wins").default(0).notNull(),
  total_earned: bigint("total_earned", { mode: "bigint" }).default(sql`0`).notNull(),
  created_at: timestamp("created_at").defaultNow().notNull(),
  updated_at: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  walletAddressIdx: index("users_wallet_address_idx").on(table.wallet_address),
}));

export const games = pgTable("games", {
  id: uuid("id").primaryKey().defaultRandom(),
  rule_type: ruleTypeEnum("rule_type").notNull(),
  game_type: gameTypeEnum("game_type").default("checkers").notNull(),
  stake: bigint("stake", { mode: "bigint" }).notNull(),
  status: gameStatusEnum("status").default("waiting").notNull(),
  player1_id: uuid("player1_id")
    .notNull()
    .references(() => users.id),
  player2_id: uuid("player2_id").references(() => users.id),
  winner_id: uuid("winner_id").references(() => users.id),
  current_turn: playerColorEnum("current_turn").default("red"),
  board_state: json("board_state").notNull(),
  active_capture_position: json("active_capture_position"),
  must_continue_capture: integer("must_continue_capture").default(0).notNull(),
  contract_game_id: varchar("contract_game_id", { length: 100 }),
  invite_code: varchar("invite_code", { length: 20 }).unique(),
  matchmaking_type: matchmakingTypeEnum("matchmaking_type").notNull(),
  game_mode: gameModeEnum("game_mode").default("competitive").notNull(),
  ai_difficulty: aiDifficultyEnum("ai_difficulty"),
  paused_by: uuid("paused_by").references(() => users.id),
  paused_at: timestamp("paused_at"),
  draw_offered_by: uuid("draw_offered_by").references(() => users.id),
  draw_offered_at: timestamp("draw_offered_at"),
  // Private game support for CheckersEscrowV4
  allowed_opponent: varchar("allowed_opponent", { length: 42 }), // null for public games, wallet address for private
  is_private: integer("is_private").default(0).notNull(), // 0 = public, 1 = private
  // Poker-specific columns — NULL for checkers/chess rows
  max_players: integer("max_players"),
  poker_phase: pokerPhaseEnum("poker_phase"),
  betting_limit: pokerBettingLimitEnum("betting_limit"),
  community_cards: json("community_cards"),  // PokerCard[]
  side_pots: json("side_pots"),              // PokerSidePot[]
  created_at: timestamp("created_at").defaultNow().notNull(),
  started_at: timestamp("started_at"),
  ended_at: timestamp("ended_at"),
}, (table) => ({
  player1Idx: index("games_player1_id_idx").on(table.player1_id),
  player2Idx: index("games_player2_id_idx").on(table.player2_id),
  statusIdx: index("games_status_idx").on(table.status),
  createdAtIdx: index("games_created_at_idx").on(table.created_at),
  gameModeIdx: index("games_game_mode_idx").on(table.game_mode),
  statusCreatedAtIdx: index("games_status_created_at_idx").on(table.status, table.created_at),
  // Composite index for active games queries (game_mode, status, created_at)
  gameModeStatusCreatedAtIdx: index("games_mode_status_created_idx").on(table.game_mode, table.status, table.created_at),
  // Index for private game filtering
  isPrivateIdx: index("games_is_private_idx").on(table.is_private),
  // Index for on-chain game lookups — every settlement and join handler queries by contract_game_id
  contractGameIdIdx: index("games_contract_game_id_idx").on(table.contract_game_id),
}));

export const moves = pgTable("moves", {
  id: uuid("id").primaryKey().defaultRandom(),
  game_id: uuid("game_id")
    .notNull()
    .references(() => games.id, { onDelete: "cascade" }),
  move_sequence: integer("move_sequence").notNull(),
  player_color: playerColorEnum("player_color").notNull(),
  move_data: json("move_data").notNull(),
  board_state_after: json("board_state_after").notNull(),
  timestamp: timestamp("timestamp").defaultNow().notNull(),
}, (table) => ({
  gameIdIdx: index("moves_game_id_idx").on(table.game_id),
  gameIdSequenceIdx: index("moves_game_id_sequence_idx").on(table.game_id, table.move_sequence),
}));

export const transactions = pgTable("transactions", {
  id: uuid("id").primaryKey().defaultRandom(),
  game_id: uuid("game_id")
    .notNull()
    .references(() => games.id, { onDelete: "cascade" }),
  user_id: uuid("user_id")
    .notNull()
    .references(() => users.id),
  tx_hash: varchar("tx_hash", { length: 66 }).notNull(),
  type: transactionTypeEnum("type").notNull(),
  amount: bigint("amount", { mode: "bigint" }).notNull(),
  status: transactionStatusEnum("status").default("pending").notNull(),
  created_at: timestamp("created_at").defaultNow().notNull(),
  confirmed_at: timestamp("confirmed_at"),
}, (table) => ({
  userIdIdx: index("transactions_user_id_idx").on(table.user_id),
}));

/**
 * Immutable audit trail for every EIP-712 settlement signature issued by the backend.
 * Each row records who requested it, from where, what outcome was claimed, and the
 * signature hash — enabling post-hoc fraud detection and dispute resolution.
 */
export const settlementAudit = pgTable("settlement_audit", {
  id: uuid("id").primaryKey().defaultRandom(),
  game_id: uuid("game_id")
    .notNull()
    .references(() => games.id, { onDelete: "cascade" }),
  contract_game_id: varchar("contract_game_id", { length: 78 }),  // on-chain nonce as string
  outcome: varchar("outcome", { length: 10 }).notNull(),           // 'host' | 'opponent' | 'draw'
  requester_ip: varchar("requester_ip", { length: 45 }),           // IPv4 or IPv6
  signature_hash: varchar("signature_hash", { length: 66 }),       // keccak256 of the EIP-712 sig
  signed_at: timestamp("signed_at").defaultNow().notNull(),
}, (table) => ({
  gameIdIdx: index("settlement_audit_game_id_idx").on(table.game_id),
  signedAtIdx: index("settlement_audit_signed_at_idx").on(table.signed_at),
}));

// ── Poker-specific tables ─────────────────────────────────────────────────────

// Per-seat player registry for poker tables (checkers/chess don't use this)
export const game_players = pgTable("game_players", {
  id:             uuid("id").primaryKey().defaultRandom(),
  game_id:        uuid("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
  user_id:        uuid("user_id").notNull().references(() => users.id),
  wallet_address: varchar("wallet_address", { length: 42 }).notNull(),
  seat_index:     integer("seat_index").notNull(),   // 0-based seat (0 = dealer/host)
  has_deposited:  boolean("has_deposited").notNull().default(false),
  has_folded:     boolean("has_folded").notNull().default(false),
  is_all_in:      boolean("is_all_in").notNull().default(false),
  stack:          bigint("stack", { mode: "bigint" }).notNull().default(sql`0`),
  joined_at:      timestamp("joined_at").defaultNow().notNull(),
}, (table) => ({
  gameIdIdx: index("game_players_game_id_idx").on(table.game_id),
  userIdIdx: index("game_players_user_id_idx").on(table.user_id),
  gameUserUnique: uniqueIndex("game_players_game_user_unique").on(table.game_id, table.user_id),
  gameSeatUnique: uniqueIndex("game_players_game_seat_unique").on(table.game_id, table.seat_index),
}));

// Per-action audit log — used to reconstruct game state and generate settlement proof
export const poker_actions = pgTable("poker_actions", {
  id:         uuid("id").primaryKey().defaultRandom(),
  game_id:    uuid("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
  user_id:    uuid("user_id").notNull().references(() => users.id),
  phase:      pokerPhaseEnum("phase").notNull(),
  action:     pokerActionTypeEnum("action").notNull(),
  amount:     bigint("amount", { mode: "bigint" }),   // non-null for raise/call/all_in
  sequence:   integer("sequence").notNull(),           // global action order within the game
  created_at: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  gameIdIdx:    index("poker_actions_game_id_idx").on(table.game_id),
  gameSeqIdx:   index("poker_actions_game_seq_idx").on(table.game_id, table.sequence),
}));

export const leaderboard = pgTable("leaderboard", {
  user_id: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  total_earned: bigint("total_earned", { mode: "bigint" }).notNull(),
  total_wins: integer("total_wins").notNull(),
  total_games: integer("total_games").notNull(),
  rank: integer("rank"),
  updated_at: timestamp("updated_at").defaultNow().notNull(),
});

// ============ TOURNAMENT TABLES ============

export const tournaments = pgTable("tournaments", {
  id: uuid("id").primaryKey().defaultRandom(),
  contract_tournament_id: bigint("contract_tournament_id", { mode: "bigint" }).notNull().unique(),
  contract_address: varchar("contract_address", { length: 42 }).notNull(),
  name: varchar("name", { length: 100 }).notNull(),
  description: text("description"),
  game_type: gameTypeEnum("game_type").notNull(), // 'checkers' or 'chess'
  tournament_type: integer("tournament_type").default(0).notNull(), // 0=Swiss, 1=SingleElimination
  registration_mode: integer("registration_mode").default(0).notNull(), // 0=Free, 1=Paid
  max_players: integer("max_players").notNull(),
  entry_fee: bigint("entry_fee", { mode: "bigint" }).notNull(),
  start_time: timestamp("start_time"),
  end_time: timestamp("end_time"),
  registration_period: integer("registration_period").notNull(), // in seconds
  current_round: integer("current_round").default(0).notNull(),
  total_rounds: integer("total_rounds"),
  bracket_size: integer("bracket_size"), // For Single Elimination
  status: tournamentStatusEnum("status").default("registration").notNull(),
  prize_pool: bigint("prize_pool", { mode: "bigint" }).default(sql`0`).notNull(),
  platform_fee: bigint("platform_fee", { mode: "bigint" }).default(sql`0`).notNull(),
  rebate_pool: bigint("rebate_pool", { mode: "bigint" }).default(sql`0`).notNull(),
  creator_id: uuid("creator_id").references(() => users.id),
  host_wallet: varchar("host_wallet", { length: 42 }).notNull().references(() => users.wallet_address),

  pairing_submitter: varchar("pairing_submitter", { length: 42 }).notNull(),
  backend_oracle: varchar("backend_oracle", { length: 42 }).notNull(),
  whitelist: json("whitelist"), // Array of addresses
  passcode_hash: varchar("passcode_hash", { length: 66 }),
  short_code: varchar("short_code", { length: 10 }).unique(),
  created_at: timestamp("created_at").defaultNow().notNull(),
  started_at: timestamp("started_at"),
  finalized_at: timestamp("finalized_at"),
  completed_at: timestamp("completed_at"),
}, (table) => ({
  contractTournamentIdIdx: index("tournaments_contract_id_idx").on(table.contract_tournament_id),
  statusIdx: index("tournaments_status_idx").on(table.status),
  createdAtIdx: index("tournaments_created_at_idx").on(table.created_at),
  statusCreatedAtIdx: index("tournaments_status_created_at_idx").on(table.status, table.created_at),
  hostNameUnique: uniqueIndex("tournaments_host_name_unique").on(table.host_wallet, table.name),

}));

export const tournament_players = pgTable("tournament_players", {
  id: uuid("id").primaryKey().defaultRandom(),
  tournament_id: uuid("tournament_id")
    .notNull()
    .references(() => tournaments.id, { onDelete: "cascade" }),
  user_id: uuid("user_id")
    .notNull()
    .references(() => users.id),
  wallet_address: varchar("wallet_address", { length: 42 }).notNull(),
  score: integer("score").default(0).notNull(), // Doubled for half-points (e.g., 5.5 = 11)
  buchholz_score: integer("buchholz_score").default(0).notNull(), // Tiebreaker score
  has_withdrawn: integer("has_withdrawn").default(0).notNull(), // 0 = active, 1 = withdrawn
  claimed_prize: integer("claimed_prize").default(0).notNull(), // 0 = not claimed, 1 = claimed
  claimed_rebate: integer("claimed_rebate").default(0).notNull(), // 0 = not claimed, 1 = claimed
  total_claimed: bigint("total_claimed", { mode: "bigint" }).default(sql`0`).notNull(),
  registered_at: timestamp("registered_at").defaultNow().notNull(),
}, (table) => ({
  tournamentIdIdx: index("tournament_players_tournament_id_idx").on(table.tournament_id),
  userIdIdx: index("tournament_players_user_id_idx").on(table.user_id),
  tournamentUserIdx: index("tournament_players_tournament_user_idx").on(table.tournament_id, table.user_id),
  scoreIdx: index("tournament_players_score_idx").on(table.tournament_id, table.score),
}));

export const tournament_matches = pgTable("tournament_matches", {
  id: uuid("id").primaryKey().defaultRandom(),
  tournament_id: uuid("tournament_id")
    .notNull()
    .references(() => tournaments.id, { onDelete: "cascade" }),
  round: integer("round").notNull(),
  match_index: integer("match_index").notNull(), // Index in contract matches array
  player_a_id: uuid("player_a_id").references(() => users.id),
  player_b_id: uuid("player_b_id").references(() => users.id), // NULL for bye
  game_id: uuid("game_id").references(() => games.id), // Links to actual chess game
  result: matchResultEnum("result").default("pending").notNull(),
  recorded_onchain: integer("recorded_onchain").default(0).notNull(), // 0 = not recorded, 1 = recorded
  onchain_txhash: varchar("onchain_txhash", { length: 66 }),
  backend_proof_json: json("backend_proof_json"), // Evidence/proof data
  created_at: timestamp("created_at").defaultNow().notNull(),
  recorded_at: timestamp("recorded_at"),
}, (table) => ({
  tournamentIdIdx: index("tournament_matches_tournament_id_idx").on(table.tournament_id),
  roundIdx: index("tournament_matches_round_idx").on(table.tournament_id, table.round),
  gameIdIdx: index("tournament_matches_game_id_idx").on(table.game_id),
  tournamentRoundMatchIdx: index("tournament_matches_t_r_m_idx").on(table.tournament_id, table.round, table.match_index),
}));

export const tournament_rounds = pgTable("tournament_rounds", {
  id: uuid("id").primaryKey().defaultRandom(),
  tournament_id: uuid("tournament_id")
    .notNull()
    .references(() => tournaments.id, { onDelete: "cascade" }),
  round_number: integer("round_number").notNull(),
  pairings_submitted: integer("pairings_submitted").default(0).notNull(), // 0 = not submitted, 1 = submitted
  all_matches_completed: integer("all_matches_completed").default(0).notNull(), // 0 = in progress, 1 = completed
  started_at: timestamp("started_at").defaultNow().notNull(),
  completed_at: timestamp("completed_at"),
}, (table) => ({
  tournamentIdIdx: index("tournament_rounds_tournament_id_idx").on(table.tournament_id),
  tournamentRoundIdx: index("tournament_rounds_t_r_idx").on(table.tournament_id, table.round_number),
}));

export const tournament_pairings_submissions = pgTable("tournament_pairings_submissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tournament_id: uuid("tournament_id")
    .notNull()
    .references(() => tournaments.id, { onDelete: "cascade" }),
  round: integer("round").notNull(),
  pairings_payload_hash: varchar("pairings_payload_hash", { length: 66 }).notNull(), // keccak256 hash
  pairings_data: json("pairings_data").notNull(), // Full pairings array
  seed: varchar("seed", { length: 66 }), // Deterministic seed for pairing generation
  submitter_address: varchar("submitter_address", { length: 42 }).notNull(),
  txhash: varchar("txhash", { length: 66 }),
  created_at: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  tournamentIdIdx: index("tournament_pairings_tournament_id_idx").on(table.tournament_id),
  tournamentRoundIdx: index("tournament_pairings_t_r_idx").on(table.tournament_id, table.round),
  txhashIdx: index("tournament_pairings_txhash_idx").on(table.txhash),
}));

export const tournament_evidence = pgTable("tournament_evidence", {
  id: uuid("id").primaryKey().defaultRandom(),
  match_id: uuid("match_id")
    .notNull()
    .references(() => tournament_matches.id, { onDelete: "cascade" }),
  evidence_type: evidenceTypeEnum("evidence_type").notNull(),
  ipfs_cid: varchar("ipfs_cid", { length: 100 }), // IPFS content identifier
  s3_url: text("s3_url"), // S3 URL for video/screenshots
  data_json: json("data_json"), // Inline evidence data (move logs, timestamps)
  uploaded_at: timestamp("uploaded_at").defaultNow().notNull(),
}, (table) => ({
  matchIdIdx: index("tournament_evidence_match_id_idx").on(table.match_id),
  evidenceTypeIdx: index("tournament_evidence_type_idx").on(table.evidence_type),
}));

// H-01 FIX: Nonce tracking table for backend restart persistence
export const tournament_nonces = pgTable("tournament_nonces", {
  id: uuid("id").primaryKey().defaultRandom(),
  tournament_address: varchar("tournament_address", { length: 42 }).notNull(),
  signer_address: varchar("signer_address", { length: 42 }).notNull(),
  nonce: integer("nonce").default(0).notNull(),
  role: varchar("role", { length: 20 }).notNull(), // 'pairing' or 'oracle'
  created_at: timestamp("created_at").defaultNow().notNull(),
  updated_at: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  tournamentSignerIdx: index("tournament_nonces_t_s_idx").on(table.tournament_address, table.signer_address),
}));

// Relations

export const usersRelations = relations(users, ({ many }) => ({
  gamesAsPlayer1: many(games, { relationName: "player1" }),
  gamesAsPlayer2: many(games, { relationName: "player2" }),
  gamesWon: many(games, { relationName: "winner" }),
  transactions: many(transactions),
  leaderboardEntry: many(leaderboard),
}));

export const gamesRelations = relations(games, ({ one, many }) => ({
  player1: one(users, {
    fields: [games.player1_id],
    references: [users.id],
    relationName: "player1",
  }),
  player2: one(users, {
    fields: [games.player2_id],
    references: [users.id],
    relationName: "player2",
  }),
  winner: one(users, {
    fields: [games.winner_id],
    references: [users.id],
    relationName: "winner",
  }),
  moves: many(moves),
  transactions: many(transactions),
  gamePlayers: many(game_players),
  pokerActions: many(poker_actions),
}));

export const gamePlayersRelations = relations(game_players, ({ one }) => ({
  game: one(games, { fields: [game_players.game_id], references: [games.id] }),
  user: one(users, { fields: [game_players.user_id], references: [users.id] }),
}));

export const pokerActionsRelations = relations(poker_actions, ({ one }) => ({
  game: one(games, { fields: [poker_actions.game_id], references: [games.id] }),
  user: one(users, { fields: [poker_actions.user_id], references: [users.id] }),
}));

export const movesRelations = relations(moves, ({ one }) => ({
  game: one(games, {
    fields: [moves.game_id],
    references: [games.id],
  }),
}));

export const transactionsRelations = relations(transactions, ({ one }) => ({
  game: one(games, {
    fields: [transactions.game_id],
    references: [games.id],
  }),
  user: one(users, {
    fields: [transactions.user_id],
    references: [users.id],
  }),
}));

export const leaderboardRelations = relations(leaderboard, ({ one }) => ({
  user: one(users, {
    fields: [leaderboard.user_id],
    references: [users.id],
  }),
}));

// Tournament Relations
export const tournamentsRelations = relations(tournaments, ({ one, many }) => ({
  creator: one(users, {
    fields: [tournaments.creator_id],
    references: [users.id],
  }),
  players: many(tournament_players),
  matches: many(tournament_matches),
  rounds: many(tournament_rounds),
  pairings: many(tournament_pairings_submissions),
}));

export const tournamentPlayersRelations = relations(tournament_players, ({ one }) => ({
  tournament: one(tournaments, {
    fields: [tournament_players.tournament_id],
    references: [tournaments.id],
  }),
  user: one(users, {
    fields: [tournament_players.user_id],
    references: [users.id],
  }),
}));

export const tournamentMatchesRelations = relations(tournament_matches, ({ one, many }) => ({
  tournament: one(tournaments, {
    fields: [tournament_matches.tournament_id],
    references: [tournaments.id],
  }),
  playerA: one(users, {
    fields: [tournament_matches.player_a_id],
    references: [users.id],
    relationName: "playerA",
  }),
  playerB: one(users, {
    fields: [tournament_matches.player_b_id],
    references: [users.id],
    relationName: "playerB",
  }),
  game: one(games, {
    fields: [tournament_matches.game_id],
    references: [games.id],
  }),
  evidence: many(tournament_evidence),
}));

export const tournamentRoundsRelations = relations(tournament_rounds, ({ one }) => ({
  tournament: one(tournaments, {
    fields: [tournament_rounds.tournament_id],
    references: [tournaments.id],
  }),
}));

export const tournamentPairingsRelations = relations(tournament_pairings_submissions, ({ one }) => ({
  tournament: one(tournaments, {
    fields: [tournament_pairings_submissions.tournament_id],
    references: [tournaments.id],
  }),
}));

export const tournamentEvidenceRelations = relations(tournament_evidence, ({ one }) => ({
  match: one(tournament_matches, {
    fields: [tournament_evidence.match_id],
    references: [tournament_matches.id],
  }),
}));

// Type exports
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export type Game = typeof games.$inferSelect;
export type NewGame = typeof games.$inferInsert;

export type Move = typeof moves.$inferSelect;
export type NewMove = typeof moves.$inferInsert;

export type Transaction = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;

export type LeaderboardEntry = typeof leaderboard.$inferSelect;
export type NewLeaderboardEntry = typeof leaderboard.$inferInsert;

// Tournament Type Exports
export type Tournament = typeof tournaments.$inferSelect;
export type NewTournament = typeof tournaments.$inferInsert;

export type TournamentPlayer = typeof tournament_players.$inferSelect;
export type NewTournamentPlayer = typeof tournament_players.$inferInsert;

export type TournamentMatch = typeof tournament_matches.$inferSelect;
export type NewTournamentMatch = typeof tournament_matches.$inferInsert;

export type TournamentRound = typeof tournament_rounds.$inferSelect;
export type NewTournamentRound = typeof tournament_rounds.$inferInsert;

export type TournamentPairingsSubmission = typeof tournament_pairings_submissions.$inferSelect;
export type NewTournamentPairingsSubmission = typeof tournament_pairings_submissions.$inferInsert;

export type TournamentEvidence = typeof tournament_evidence.$inferSelect;
export type NewTournamentEvidence = typeof tournament_evidence.$inferInsert;

export type TournamentNonce = typeof tournament_nonces.$inferSelect;
export type NewTournamentNonce = typeof tournament_nonces.$inferInsert;

// Poker Type Exports
export type GamePlayer = typeof game_players.$inferSelect;
export type NewGamePlayer = typeof game_players.$inferInsert;

export type PokerActionRow = typeof poker_actions.$inferSelect;
export type NewPokerActionRow = typeof poker_actions.$inferInsert;
