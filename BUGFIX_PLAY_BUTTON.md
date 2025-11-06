# Bug Fix: Play Button Unresponsive

## Issue
The play button in the game lobby was unresponsive and not triggering game initialization.

## Root Cause
The `useExistingSocket()` hook in `/apps/frontend/src/lib/useSocket.ts` was not reactive to socket initialization:

1. Components using `useExistingSocket()` (like Lobby) could mount before the socket was initialized
2. The hook's useEffect had empty dependencies `[]`, running only once on mount
3. If the socket wasn't available at mount time, the hook would never detect it later
4. This caused `isConnected` to remain `false`, keeping the play button disabled

## Solution
Modified the `useExistingSocket()` hook to:

1. **Poll for socket initialization**: Added a setInterval that checks every 100ms for a new socket instance
2. **Update socket state**: When a socket is detected, update the component's socket state
3. **Reactive dependencies**: Changed useEffect dependency from `[]` to `[socket]` so it re-runs when socket changes
4. **Proper cleanup**: Clear the interval and remove event listeners on cleanup

## Technical Details

### Before
```typescript
useEffect(() => {
  const currentSocket = getSocket();
  setSocket(currentSocket);
  
  if (!currentSocket) {
    return; // Never re-checks!
  }
  
  // ... listeners
}, []); // Empty deps - runs once
```

### After
```typescript
useEffect(() => {
  // Poll for socket
  const checkSocketInterval = setInterval(() => {
    const currentSocket = getSocket();
    if (currentSocket && currentSocket !== socket) {
      setSocket(currentSocket);
      updateConnectionState();
    }
  }, 100);
  
  // Set up listeners if socket exists
  if (socket) {
    updateConnectionState();
    socket.on("connect", updateConnectionState);
    socket.on("disconnect", updateConnectionState);
  }
  
  return () => {
    clearInterval(checkSocketInterval);
    if (socket) {
      socket.off("connect", updateConnectionState);
      socket.off("disconnect", updateConnectionState);
    }
  };
}, [socket]); // Re-runs when socket changes
```

## Impact
- ✅ Play button now responds correctly after wallet connection
- ✅ All components using `useExistingSocket()` benefit from the fix:
  - Lobby (play mode)
  - FreePlayLobby (practice mode)
  - ActiveGames
  - GameRoom
- ✅ No breaking changes to existing functionality
- ✅ Socket connection state is properly maintained

## Testing
To verify the fix:
1. Load the app
2. Connect your wallet
3. Wait for socket to initialize
4. Click the "Play" button - it should now be responsive and create a game
