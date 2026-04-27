export interface MateContext {
  winStreak: number;
  totalGames: number;
  winRate: number;
  preferredGame: string | null;
  visitCount: number;
  timeOfDay: "morning" | "afternoon" | "evening" | "night";
  lastStake: string | null;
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
  };
  const game = gameLabels[gameType] ?? capitalize(gameType);
  const rule = ruleType && ruleLabels[ruleType] ? `${ruleLabels[ruleType]} ` : "";
  return `${rule}${game} · $${stake}`;
}

// Mate reacts when user picks a rule
export function getMateRulesReaction(
  rule: string,
  ctx: MateContext
): string | null {
  const r = rule.toLowerCase();
  const { winStreak, preferredGame, visitCount } = ctx;

  if (r === "international") {
    if (preferredGame === "checkers" && visitCount > 3) return "Good choice. You know this one.";
    return "Real checkers. Good choice.";
  }
  if (r === "american") return "Clean and quick.";
  if (r === "french") return "Close to International. Slight variation.";
  if (r === "brazilian") return "Fast version. Stay sharp.";
  if (r === "turkish") return "Different angles. Interesting.";
  if (r === "russian") {
    if (winStreak < -2) return "Russian rules after a rough run. Bold.";
    return "Flying kings. High risk, high reward.";
  }
  return null;
}

// Mate reacts when user picks a stake
export function getMateStakeReaction(
  stake: number,
  ctx: MateContext
): string | null {
  const { winStreak, totalGames, winRate, timeOfDay } = ctx;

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
