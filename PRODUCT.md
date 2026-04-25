# Product

## Register

product

## Users

**Dual audience with a shared core need: competitive fairness.**

- **Web3 natives** (Farcaster/Base users): Crypto is their default context. They expect wallet UX to feel seamless, on-chain mechanics to be visible without being overwhelming, and the "trustless" value prop to feel natural — not like a feature they need to be sold on.
- **Skill players from Chess.com / traditional gaming**: Discovering Playmate as a place to play Chess or Checkers and earn real money. Real stakes are the hook. Tournament hosting is the retention mechanic. They need to trust the platform before they'll risk anything.

**Context of use**: Mobile-first (Farcaster Mini App). Sessions are focused — a player opens this with intention. Not casual browsing. They're here to play, find a match, or check results. Every screen competes with the high-focus state of a person ready to play.

**Jobs to be done**:
1. Find and join a match quickly (primary)
2. Stake USDC and trust the payout will be fair (trust-critical)
3. Host or join tournaments (power-user, retention)
4. Review results and earnings history

## Product Purpose

Playmate is a skill-based, real-money Chess and Checkers platform built on Base. Players wager USDC through a smart contract escrow, play in real-time via WebSockets, and settle winnings on-chain. Delivered as a Farcaster Mini App — the game lives in the social layer where the players already are. Success looks like a player finding a fair match, playing it cleanly, and getting paid out without friction or doubt.

## Brand Personality

**Three words: Playful. Fast. Trustworthy.**

- **Playful**: This is a game. Competition should feel alive, not corporate. There's delight in a well-played move, a win screen, a tight match. The interface should have personality without being frivolous.
- **Fast**: Zero friction from intention to action. Matches are found in seconds. Stakes are set in one tap. The UI never slows the player down.
- **Trustworthy**: Real money is on the line. The interface must communicate reliability — not through heavy warnings and disclaimers, but through precision, consistency, and calm.

**Emotional goal**: Calm confidence with a thrill of competition. Like a seasoned chess player who knows their odds are good but still feels the stakes. Not anxious. Not reckless. Focused and alive.

**Aesthetic direction**: Refined competitive — clean and precise as a chessboard, with moments of personality and energy. The UI should feel like a well-designed sports platform that happens to be on-chain, not like a DeFi product that added a game. Dark-primary. Use glassmorphism for elevated overlays and game-state surfaces; hard edges and high contrast for navigation, data, and settings. Never mix them in the same component.

**Reference feel**: The focus and precision of Lichess combined with the speed and directness of a mobile sports betting app — but warmer and more playful than either.

## Anti-references

- DeFi products with game modes bolted on — neon gradients, coin rain, yield farming aesthetics
- Inconsistent use of glassmorphism vs. hard brutalist edges mixed in the same component
- Generic card grids with icon + heading + text repeated at the same scale
- Glassmorphism used decoratively with no functional reason
- Both Space Grotesk and Space Mono used interchangeably — they must have distinct roles
- Pure `#000000` / `#ffffff` neutrals without any brand hue tint

## Design Principles

1. **The board is the hero.** Every other UI element exists to get the player to the game and out of the way once they're in it. Nothing competes with the board for attention during play.

2. **Trust through precision.** Consistency, tight spacing, and deliberate typography choices communicate reliability more than any badge or shield icon. Sloppy UI = unsafe money.

3. **Delight at the right moments.** The win state, the match found notification, the successful payout — these are peak-end moments. Invest motion and personality here, not in decorative elements on every card.

4. **Speed is a design value.** Every interaction should feel instant. Optimistic UI, no loading spinners on actions the user already knows will succeed, zero confirmation friction on low-stakes actions.

5. **One aesthetic language.** Glassmorphism for elevated overlays and game-state surfaces. Hard edges and high contrast for navigation, data, and settings. Never both in the same component.

## Accessibility & Inclusion

- Target WCAG 2.1 AA minimum for color contrast.
- Support reduced motion — game animations must respect `prefers-reduced-motion`.
- Board pieces must be distinguishable beyond color alone (pattern, shape, or label fallback) to support color-blind users.
- Touch targets minimum 44x44px — all critical actions reachable one-handed on mobile.
