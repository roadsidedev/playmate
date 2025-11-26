# Mandatory Capture in International Draughts

This document explains how mandatory capture is implemented in the International Draughts variant.

## Overview

In International Draughts, **mandatory capture** means that:

1. **If ANY of your pieces can capture an opponent's piece, you MUST make a capture move** - You cannot make a simple (non-capture) move when a capture is available anywhere on the board.

2. **Once you start a capture sequence, you MUST complete it** - If your piece captures an opponent's piece and can immediately capture another piece from the new position, you must continue capturing until no more captures are possible.

3. **You can choose which capture path to follow** - If multiple pieces can capture, or if a piece has multiple capture options, you can choose which path to take. However, once you choose a path, you must complete the entire sequence.

## Implementation Details

### Configuration

The International rules are configured in `/packages/game-engine/src/rules/configs.ts`:

```typescript
[RuleType.INTERNATIONAL]: {
  mandatoryCapture: true,              // Captures are mandatory
  mandatoryMaximumCapture: false,      // Player can choose any capture path
  multipleCaptures: true,              // Support multi-jump sequences
  flyingKings: true,                   // Kings can move any distance
  menCaptureBackward: true,            // Men can also capture backward
  // ...
}
```

### Key Components

#### 1. Simple Move Validation (`validator.ts:411-422`)

When validating a simple move, the system checks if ANY piece of the player's color has captures available:

```typescript
if (this.config.mandatoryCapture && !activeCapturePosition) {
  const hasCaptures = this.hasAvailableCaptures(board, piece.color);
  if (hasCaptures) {
    return {
      move,
      isValid: false,
      reason: "Must make a capture move when available",
    };
  }
}
```

The `hasAvailableCaptures()` function scans ALL pieces of the player's color to see if any can capture.

#### 2. Multi-Capture Continuation (`engine.ts:124-134`)

After applying a capture move, the engine checks if more captures are available from the new position:

```typescript
let capturesAvailable = false;
if (wasCapture && this.config.multipleCaptures) {
  capturesAvailable = this.checkContinuationCaptures(
    newBoard,
    piece.position,
    playerColor,
    wasPromotion,
  );
}
```

If continuation captures are available:

- The `active_capture_position` is set to the piece's new position
- The turn remains with the same player
- The next move MUST be from that position

#### 3. Active Capture Enforcement (`validator.ts:43-53`)

When there's an active capture position, the validator ensures the move continues from that position:

```typescript
if (activeCapturePosition) {
  if (
    move.from.row !== activeCapturePosition.row ||
    move.from.col !== activeCapturePosition.col
  ) {
    return {
      move,
      isValid: false,
      reason: "Must continue multi-jump capture with the same piece",
    };
  }
}
```

### Game Flow Example

Consider this scenario:

```
Initial Board:
  - Red piece at (3,2)
  - Black piece at (4,3)
  - Black piece at (6,5)
  - Another Red piece at (3,4)
```

1. **Red must capture** - Red cannot make a simple move with the piece at (3,4) because the piece at (3,2) can capture.

2. **Red captures first piece** - Red moves from (3,2) to (5,4), capturing the black piece at (4,3).

3. **Red must continue** - The game detects another capture is available from (5,4). The turn stays with Red, and `active_capture_position` is set to (5,4).

4. **Red completes sequence** - Red must move from (5,4) to (7,6), capturing the black piece at (6,5).

5. **Turn switches** - Only after the capture sequence is complete does the turn switch to Black.

## Flying Kings

For International Draughts, kings are "flying" - they can move any distance along a diagonal. Multi-capture rules still apply:

- A flying king can capture a piece at any distance
- After capturing, it can land on any empty square beyond the captured piece (on the same diagonal)
- If additional captures are available from the landing position, they must be completed

## Testing

Comprehensive tests are available in `/packages/game-engine/src/__tests__/mandatory-capture.test.ts` covering:

- ✅ Simple moves blocked when captures available
- ✅ Capture moves allowed when captures available
- ✅ Simple moves allowed when no captures available
- ✅ Continuation of capture sequences enforced
- ✅ Multi-capture sequences must be completed
- ✅ Choice between multiple capture paths
- ✅ Flying kings multi-capture

Run tests with:

```bash
cd packages/game-engine
pnpm test mandatory-capture.test.ts
```

## Frontend Integration

The frontend should:

1. **Highlight available captures** - When it's a player's turn, highlight all pieces that can capture
2. **Show active capture state** - If a capture sequence is in progress, visually indicate which piece must continue
3. **Disable non-capture moves** - Grey out or disable pieces that cannot be moved due to mandatory capture
4. **Display validation errors** - Show clear error messages when a player attempts an invalid move

## Related Files

- `/packages/game-engine/src/rules/configs.ts` - Rule configurations
- `/packages/game-engine/src/validator.ts` - Move validation logic
- `/packages/game-engine/src/engine.ts` - Game engine and move application
- `/apps/backend/src/services/GameService.ts` - Backend game state management
- `/packages/game-engine/src/__tests__/mandatory-capture.test.ts` - Test suite
