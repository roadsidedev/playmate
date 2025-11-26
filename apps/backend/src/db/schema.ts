import {
  pgTable,
  uuid,
  varchar,
  bigint,
  integer,
  timestamp,
  json,
  text,
  pgEnum,
  index,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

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
]);

export const gameTypeEnum = pgEnum("game_type", ["checkers", "chess"]);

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

export const matchmakingTypeEnum = pgEnum("matchmaking_type", [
  "auto",
  "invite",
]);

export const gameModeEnum = pgEnum("game_mode", ["competitive", "free_play"]);

export const aiDifficultyEnum = pgEnum("ai_difficulty", [
  "easy",
  "medium",
  "hard",
]);

// Tables

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    farcaster_id: varchar("farcaster_id", { length: 255 }).unique(),
    wallet_address: varchar("wallet_address", { length: 42 })
      .notNull()
      .unique(),
    username: varchar("username", { length: 255 }),
    display_name: varchar("display_name", { length: 255 }),
    pfp_url: text("pfp_url"),
    total_games: integer("total_games").default(0).notNull(),
    total_wins: integer("total_wins").default(0).notNull(),
    total_earned: bigint("total_earned", { mode: "bigint" })
      .$defaultFn(() => BigInt(0))
      .notNull(),
    created_at: timestamp("created_at").defaultNow().notNull(),
    updated_at: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    walletAddressIdx: index("users_wallet_address_idx").on(
      table.wallet_address,
    ),
  }),
);

export const games = pgTable(
  "games",
  {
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
    must_continue_capture: integer("must_continue_capture")
      .default(0)
      .notNull(),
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
    created_at: timestamp("created_at").defaultNow().notNull(),
    started_at: timestamp("started_at"),
    ended_at: timestamp("ended_at"),
  },
  (table) => ({
    player1Idx: index("games_player1_id_idx").on(table.player1_id),
    player2Idx: index("games_player2_id_idx").on(table.player2_id),
    statusIdx: index("games_status_idx").on(table.status),
    createdAtIdx: index("games_created_at_idx").on(table.created_at),
    gameModeIdx: index("games_game_mode_idx").on(table.game_mode),
    statusCreatedAtIdx: index("games_status_created_at_idx").on(
      table.status,
      table.created_at,
    ),
    // Composite index for active games queries (game_mode, status, created_at)
    gameModeStatusCreatedAtIdx: index("games_mode_status_created_idx").on(
      table.game_mode,
      table.status,
      table.created_at,
    ),
    // Index for private game filtering
    isPrivateIdx: index("games_is_private_idx").on(table.is_private),
  }),
);

export const moves = pgTable(
  "moves",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    game_id: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    move_sequence: integer("move_sequence").notNull(),
    player_color: playerColorEnum("player_color").notNull(),
    move_data: json("move_data").notNull(),
    board_state_after: json("board_state_after").notNull(),
    timestamp: timestamp("timestamp").defaultNow().notNull(),
  },
  (table) => ({
    gameIdIdx: index("moves_game_id_idx").on(table.game_id),
    gameIdSequenceIdx: index("moves_game_id_sequence_idx").on(
      table.game_id,
      table.move_sequence,
    ),
  }),
);

export const transactions = pgTable(
  "transactions",
  {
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
  },
  (table) => ({
    userIdIdx: index("transactions_user_id_idx").on(table.user_id),
  }),
);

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
