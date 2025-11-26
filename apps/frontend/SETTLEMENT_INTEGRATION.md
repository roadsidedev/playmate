/\*\*

- INTEGRATION EXAMPLE: How to add settlement to GameRoom.tsx
-
- This file shows how to integrate the SettlementButton into the game completion modal
  \*/

// 1. Add import at the top of GameRoom.tsx:
import { SettlementButton } from './SettlementButton';

// 2. In the game completion modal (around line 1201-1247), add the settlement button
// for competitive games. Replace the existing modal content with:

/\*
{gameStatus === GameStatus.COMPLETED && (

  <div className="fixed inset-0 z-50 flex items-center justify-center bg-[color:var(--bg-overlay)] p-4 backdrop-blur-sm">
    <div className="w-full max-w-md rounded-[32px] border border-[color:var(--card-border)] bg-[color:var(--card)] px-6 py-8 text-center shadow-[0_35px_80px_rgba(0,0,0,0.3)]">
      <div className="space-y-4">
        <div className="flex items-center justify-center gap-3 text-2xl font-semibold text-[color:var(--text-primary)]">
          {winner === null ? (
            <Equal className="h-7 w-7 text-[color:var(--text-secondary)]" />
          ) : didIWin ? (
            <Trophy className="h-7 w-7 text-[color:var(--warning)]" />
          ) : (
            <Crown className="h-7 w-7 text-[color:var(--primary)]" />
          )}
          <span>{winner === null ? "Draw" : didIWin ? "Victory" : "Good Game"}</span>
        </div>
        <p className="text-sm text-[color:var(--text-secondary)]">
          {winner === null
            ? isFreePlay
              ? "The game ended in a draw."
              : "Game ended in a draw. Stakes returned to both players."
            : didIWin
            ? isFreePlay
              ? "You outplayed your opponent."
              : `You won ${prizeAmount.toFixed(2)} USDC!`
            : isFreePlay
            ? "Practice makes perfect—try another match."
            : "Your opponent takes the prize this time."}
        </p>

        {/* ADD SETTLEMENT BUTTON FOR COMPETITIVE GAMES */}
        {!isFreePlay && game?.contract_game_id && (
          <div className="py-2">
            <SettlementButton
              gameId={game.contract_game_id}
              winner={
                winner === null
                  ? 'draw'
                  : didIWin
                  ? playerColor === PlayerColor.RED
                    ? 'host'
                    : 'opponent'
                  : playerColor === PlayerColor.RED
                  ? 'opponent'
                  : 'host'
              }
              isWinner={didIWin}
              onSuccess={() => {
                console.log('Game settled successfully!');
              }}
            />
          </div>
        )}

        <div className="flex gap-3">
          <Button
            variant="outline"
            className="flex-1 rounded-3xl py-4 text-base font-semibold"
            onClick={handleReplay}
          >
            <RotateCcw className="h-5 w-5 mr-2" />
            {isFreePlay ? "Restart" : "Replay"}
          </Button>
          <Button
            className="flex-1 rounded-3xl py-4 text-base font-semibold"
            onClick={handleExitMatch}
          >
            Lobby
          </Button>
        </div>
      </div>
    </div>

  </div>
)}
*/

// 3. That's it! The SettlementButton will:
// - Call the backend /api/games/:gameId/sign-result endpoint
// - Get the EIP-712 signature
// - Settle the game on-chain
// - Show loading states and success/error messages
// - Display transaction link on Base Sepolia

// ALTERNATIVE: If you want more control, use the hook directly:
/\*
import { useGameSettlement } from '@/lib/useGameSettlement';

function MyComponent() {
const {
settleGame,
isGettingSignature,
isSettling,
isConfirming,
isSuccess,
error,
txHash,
} = useGameSettlement();

const handleSettle = async () => {
await settleGame({
gameId: '12345',
winner: 'host', // or 'opponent' or 'draw'
});
};

return (
<button onClick={handleSettle} disabled={isGettingSignature || isSettling}>
{isGettingSignature && 'Getting signature...'}
{isSettling && 'Settling...'}
{isConfirming && 'Confirming...'}
{!isGettingSignature && !isSettling && !isConfirming && 'Settle Game'}
</button>
);
}
\*/
