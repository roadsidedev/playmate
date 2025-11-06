import { pgTable, uuid, varchar, bigint, integer, timestamp, json, text, pgEnum } from "drizzle-orm/pg-core";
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

// Tables

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  farcaster_id: varchar("farcaster_id", { length: 255 }).unique(),
  wallet_address: varchar("wallet_address", { length: 42 }).notNull(),
  username: varchar("username", { length: 255 }),
  display_name: varchar("display_name", { length: 255 }),
  pfp_url: text("pfp_url"),
  total_games: integer("total_games").default(0).notNull(),
  total_wins: integer("total_wins").default(0).notNull(),
  total_earned: bigint("total_earned", { mode: "bigint" }).$defaultFn(() => BigInt(0)).notNull(),
  created_at: timestamp("created_at").defaultNow().notNull(),
  updated_at: timestamp("updated_at").defaultNow().notNull(),
});

export const games = pgTable("games", {
  id: uuid("id").primaryKey().defaultRandom(),
  rule_type: ruleTypeEnum("rule_type").notNull(),
  stake: bigint("stake", { mode: "bigint" }).notNull(),
  status: gameStatusEnum("status").default("waiting").notNull(),
  player1_id: uuid("player1_id")
    .notNull()
    .references(() => users.id),
  player2_id: uuid("player2_id").references(() => users.id),
  winner_id: uuid("winner_id").references(() => users.id),
  current_turn: playerColorEnum("current_turn").default("red"),
  board_state: json("board_state").notNull(),
  contract_game_id: varchar("contract_game_id", { length: 100 }),
  invite_code: varchar("invite_code", { length: 20 }).unique(),
  matchmaking_type: matchmakingTypeEnum("matchmaking_type").notNull(),
  game_mode: gameModeEnum("game_mode").default("competitive").notNull(),
  ai_difficulty: aiDifficultyEnum("ai_difficulty"),
  paused_by: uuid("paused_by").references(() => users.id),
  paused_at: timestamp("paused_at"),
  created_at: timestamp("created_at").defaultNow().notNull(),
  started_at: timestamp("started_at"),
  ended_at: timestamp("ended_at"),
});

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
});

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
});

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
