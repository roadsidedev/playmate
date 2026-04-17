"use client";

import { Viewport } from "./Viewport";
import { World } from "./World";
import { FloatingNav } from "./FloatingNav";
import { Notifications } from "./Notifications";
import { Portal } from "./Portal";
import { LobbyZoneWrapper, TournamentZone, LiveZone, PracticeZone, ProfileZone } from "./zones/PlaceholderZones";
import { useHashSync } from "@/hooks/useHashSync";
import { useZone } from "@/hooks/useZone";
import { AnimatePresence, motion } from "framer-motion";
import dynamic from "next/dynamic";

const GameRoom = dynamic(() => import("../GameRoom").then(mod => ({ default: mod.GameRoom })), {
  ssr: false
});

export function GameWorld() {
  useHashSync();
  const { isInGame, gameId, exitGame } = useZone();

  return (
    <>
      {/* World Layer - Contains the 3D transformed game world */}
      <div className="world-layer fixed inset-0 z-0 overflow-hidden bg-neo-platinum">
        <Viewport>
          <World>
            <div
              className="absolute"
              style={{
                width: "300vw",
                height: "300vh",
                left: "-100vw",
                top: "-100vh",
              }}
            >
              <div
                className="absolute"
                style={{ left: "100vw", top: "100vh", width: "100vw", height: "100vh" }}
              >
                <LobbyZoneWrapper zoneId="lobby" />
              </div>

              <div
                className="absolute"
                style={{ left: "100vw", top: "calc(100vh - 900px)", width: "100vw", height: "100vh" }}
              >
                <TournamentZone zoneId="tournaments" />
              </div>

              <div
                className="absolute"
                style={{ left: "calc(100vw + 900px)", top: "100vh", width: "100vw", height: "100vh" }}
              >
                <LiveZone zoneId="live" />
              </div>

              <div
                className="absolute"
                style={{ left: "calc(100vw - 900px)", top: "100vh", width: "100vw", height: "100vh" }}
              >
                <PracticeZone zoneId="practice" />
              </div>

              <div
                className="absolute"
                style={{ left: "100vw", top: "calc(100vh + 900px)", width: "100vw", height: "100vh" }}
              >
                <ProfileZone zoneId="profile" />
              </div>
            </div>
          </World>
        </Viewport>
      </div>

      {/* UI Layer - Rendered via Portal to document.body to bypass compositing issues.
          Each UI element manages its own pointer-events so nothing accidentally blocks clicks. */}
      <Portal>
        <AnimatePresence>
          {isInGame && gameId && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="fixed inset-0 z-[9999999] bg-neo-platinum overflow-hidden"
            >
              <GameRoom
                gameId={gameId}
                onBack={exitGame}
              />
            </motion.div>
          )}
        </AnimatePresence>

        <FloatingNav />
        <Notifications />
      </Portal>
    </>
  );
}