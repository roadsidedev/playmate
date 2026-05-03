export interface MateContext {
  winStreak: number;
  totalGames: number;
  winRate: number;
  preferredGame: string | null;
  visitCount: number;
  timeOfDay: "morning" | "afternoon" | "evening" | "night";
  lastStake: string | null;
  displayName?: string | null;
}

export function getTimeOfDay(): "morning" | "afternoon" | "evening" | "night" {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  if (hour >= 18 && hour < 21) return "evening";
  return "night";
}

export function capitalize(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

/** Extract first name from a display name (e.g. "John Doe" → "John") */
export function firstName(displayName: string | null | undefined): string | null {
  if (!displayName) return null;
  const trimmed = displayName.trim();
  if (!trimmed) return null;
  return trimmed.split(/\s+/)[0];
}

// Human-readable match summary for confirmation step
export function formatGameSummary(
  gameType: string,
  ruleType: string,
  stake: number
): string {
  const gameLabels: Record<string, string> = {
    checkers: "Checkers",
    chess: "Chess",
    poker: "Poker",
  };
  const ruleLabels: Record<string, string> = {
    international: "International",
    american: "American",
    french: "French",
    brazilian: "Brazilian",
    turkish: "Turkish",
    russian: "Russian",
    texas_holdem: "Texas Hold'em",
    omaha: "Omaha",
    seven_card_stud: "Seven-Card Stud",
  };
  const game = gameLabels[gameType] ?? capitalize(gameType);
  const rule = ruleType && ruleLabels[ruleType] ? `${ruleLabels[ruleType]} ` : "";
  const isPoker = gameType === "poker";
  const moneyLabel = isPoker ? `$${stake} buy-in` : `$${stake}`;
  return `${rule}${game} · ${moneyLabel}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Personalized greetings
// ─────────────────────────────────────────────────────────────────────────────

export function getPersonalizedGreeting(
  time: string,
  isFirstVisit: boolean,
  streak: number,
  name: string | null | undefined,
  lastActivity: Date | null
): string[] {
  const n = firstName(name);

  // ── First visit ──
  if (isFirstVisit) {
    return [
      n ? `Hey ${n} — welcome. Really glad you're here.` : "Hey — welcome. Really glad you're here.",
      "PlayMate is a skill-based P2P competition platform. You stake USDC, compete head-to-head, and get paid automatically based on performance.",
      "Chess, checkers, poker — and more games on the way.",
      "I'm Mate. I'll guide you through everything. Let's get you started.",
    ];
  }

  // ── Returning visitor — streak awareness ──
  if (streak >= 5) {
    return [n ? `${n}, ${streak} wins straight. You know what you're doing.` : `${streak} wins straight. You know what you're doing.`];
  }
  if (streak >= 3) {
    return [n ? `${n}, ${streak} in a row. Keep that energy going.` : `${streak} in a row. Keep that energy going.`];
  }
  if (streak === 2) {
    return [n ? `Two straight, ${n}. You're in a groove.` : "Two straight. You're in a groove."];
  }
  if (streak <= -3) {
    return [n ? `Rough patch, ${n}. But you came back — that's the move.` : "Rough patch. But you came back — that's the move."];
  }
  if (streak === -2) {
    return [n ? `Two tough ones, ${n}. This one hits different.` : "Two tough ones. This one hits different."];
  }

  // ── General return ──
  if (lastActivity) {
    return [n ? `Welcome back, ${n}. Ready to run it?` : "Welcome back. Ready to run it?"];
  }

  const greetings: Record<string, string> = {
    morning: n ? `Morning, ${n} — early start. Let's make it count.` : "Morning — early start. Let's make it count.",
    afternoon: n ? `Afternoon, ${n}. Good time for a match.` : "Afternoon. Good time for a match.",
    evening: n ? `Evening, ${n}. The best sessions usually happen now.` : "Evening. The best sessions usually happen now.",
    night: n ? `Late night, ${n}. I respect the commitment.` : "Late night. I respect the commitment.",
  };
  return [greetings[time] || greetings.morning];
}

// ─────────────────────────────────────────────────────────────────────────────
// Rule explainers — concise quick-reference for each variant
// ─────────────────────────────────────────────────────────────────────────────

/** Returns [flavor, ruleExplainer] — flavor is optional colour commentary, explainer is the actual rules. */
export function getMateRulesReaction(
  rule: string,
  ctx: MateContext
): string | null {
  const r = rule.toLowerCase();
  const { winStreak, preferredGame, visitCount } = ctx;

  // Checkers variants
  if (r === "international") {
    const flavor = preferredGame === "checkers" && visitCount > 3 ? "Your go-to. " : "";
    return `${flavor}10×10 board, 20 pieces each. Men capture backwards. Kings fly any distance diagonally. Mandatory maximum capture.`;
  }
  if (r === "american") {
    return "8×8 board, 12 pieces each. Men move and capture forward only. Kings move one square in any diagonal direction. Simple and fast.";
  }
  if (r === "french") {
    return "Same 10×10 board as International. Main difference: kings don't fly — they move one square at a time. Mandatory capture still applies.";
  }
  if (r === "brazilian") {
    return "8×8 board with International-style rules. Flying kings, mandatory maximum capture. Plays faster due to the smaller board.";
  }
  if (r === "turkish") {
    return "8×8 board, but pieces move orthogonally — forward and sideways, not diagonally. Kings move any distance in a straight line. Unique feel.";
  }
  if (r === "russian") {
    const flavor = winStreak < -2 ? "Bold pick after a rough run. " : "";
    return `${flavor}8×8 board with flying kings. Men can capture backwards. A man that reaches the last row mid-capture becomes a king immediately.`;
  }

  // Chess (no sub-variants currently, but future-proof)
  if (r === "chess_standard") {
    return null; // Standard chess needs no explanation
  }

  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Tournament format explainers
// ─────────────────────────────────────────────────────────────────────────────

export function getTournamentFormatExplainer(format: string): string | null {
  switch (format) {
    case "single_elimination":
      return "Lose once and you're out. Each round halves the field. Last player standing wins. Fast and high-stakes.";
    case "round_robin":
      return "Every player faces every other player once. Most wins takes it. Fairest format — no bad bracket luck.";
    case "swiss":
      return "Multiple rounds, but no elimination. After each round, players with similar records get paired. Efficient way to rank a large field without playing every matchup.";
    default:
      return null;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Stake / buy-in reactions
// ─────────────────────────────────────────────────────────────────────────────

// Mate reacts when user picks a stake
export function getMateStakeReaction(
  stake: number,
  ctx: MateContext,
  gameType?: string
): string | null {
  const { winStreak, totalGames, winRate, timeOfDay } = ctx;
  const isPoker = gameType === "poker";

  if (isPoker) {
    if (stake >= 50) return "Big table. Let's see who shows up.";
    if (stake >= 25) return "Solid buy-in. Enough to keep people honest.";
    if (stake <= 5 && totalGames <= 2) return "Low buy-in — good way to learn the ropes.";
    if (stake <= 5) return "Micro stakes. Low risk, pure reads.";
    return null;
  }

  if (stake >= 50) {
    if (winStreak < -2) return "Bold after a rough run.";
    if (timeOfDay === "night") return "Late-night money match. Respect.";
    return "High stakes. Let's go.";
  }
  if (stake >= 25) {
    if (winRate < 35 && totalGames > 8) return "High confidence for that win rate. I like it.";
    if (winStreak >= 3) return `${winStreak} straight. This is the right call.`;
    return "Serious stakes.";
  }
  if (stake <= 5 && totalGames <= 2) return "Good place to start.";
  if (stake <= 5) return "Safe bet.";
  return null;
}
