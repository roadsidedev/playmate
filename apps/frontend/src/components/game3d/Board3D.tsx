"use client";

import { memo, useMemo } from "react";
import { Move, Position } from "@playmate/shared-types";

type SquareState = "selected" | "valid" | "pending" | "lastFrom" | "lastTo" | null;

interface Board3DProps {
  boardSize: number;
  selectedSquare: Position | null;
  validMoves: Position[];
  lastMove: Move | null;
  pendingMove: Move | null;
  onSquareClick: (pos: Position) => void;
}

// Converts game-engine (row, col) to 3D world coords (Y=0 is board surface)
function tileWorld(row: number, col: number, N: number): [number, number, number] {
  return [col - (N - 1) / 2, 0, (N - 1) / 2 - row];
}

export const Board3D = memo(function Board3D({
  boardSize,
  selectedSquare,
  validMoves,
  lastMove,
  pendingMove,
  onSquareClick,
}: Board3DProps) {
  const N = boardSize;
  const frameW = N + 0.8;
  const frameD = N + 0.8;

  const squareStates = useMemo(() => {
    const map = new Map<string, SquareState>();

    if (pendingMove) {
      map.set(`${pendingMove.from.row},${pendingMove.from.col}`, "pending");
      map.set(`${pendingMove.to.row},${pendingMove.to.col}`, "valid");
    } else {
      if (selectedSquare) {
        map.set(`${selectedSquare.row},${selectedSquare.col}`, "selected");
      }
      validMoves.forEach(m => {
        if (!map.has(`${m.row},${m.col}`)) map.set(`${m.row},${m.col}`, "valid");
      });
    }

    if (lastMove && !pendingMove) {
      const fromKey = `${lastMove.from.row},${lastMove.from.col}`;
      const toKey = `${lastMove.to.row},${lastMove.to.col}`;
      if (!map.has(fromKey)) map.set(fromKey, "lastFrom");
      if (!map.has(toKey)) map.set(toKey, "lastTo");
    }

    return map;
  }, [selectedSquare, validMoves, lastMove, pendingMove]);

  return (
    <>
      {/* Board frame base */}
      <mesh position={[0, -0.14, 0]} receiveShadow>
        <boxGeometry args={[frameW, 0.18, frameD]} />
        <meshStandardMaterial color="#0a1628" metalness={0.45} roughness={0.6} />
      </mesh>

      {/* Frame metallic trim */}
      <mesh position={[0, -0.05, 0]}>
        <boxGeometry args={[frameW - 0.02, 0.025, frameD - 0.02]} />
        <meshStandardMaterial color="#1a3050" metalness={0.75} roughness={0.25} />
      </mesh>

      {/* Tiles */}
      {Array.from({ length: N * N }, (_, i) => {
        const row = Math.floor(i / N);
        const col = i % N;
        const [x, y, z] = tileWorld(row, col, N);
        const isDark = (row + col) % 2 === 1;
        const state = squareStates.get(`${row},${col}`) ?? null;

        let color: string;
        let emissive: string;
        let emissiveIntensity: number;

        switch (state) {
          case "selected":
            color = "#ffd700"; emissive = "#ffd700"; emissiveIntensity = 0.4; break;
          case "pending":
            color = "#60a5fa"; emissive = "#60a5fa"; emissiveIntensity = 0.35; break;
          case "lastFrom":
          case "lastTo":
            color = isDark ? "#6b4a10" : "#c89430"; emissive = "#f59e0b"; emissiveIntensity = 0.25; break;
          default:
            color = isDark ? "#1e3048" : "#c8a97a"; emissive = "#000000"; emissiveIntensity = 0;
        }

        return (
          <mesh
            key={`t${row}-${col}`}
            position={[x, y, z]}
            receiveShadow
            onClick={(e) => { e.stopPropagation(); onSquareClick({ row, col }); }}
          >
            <boxGeometry args={[0.98, 0.12, 0.98]} />
            <meshStandardMaterial
              color={color}
              emissive={emissive}
              emissiveIntensity={emissiveIntensity}
              metalness={0.1}
              roughness={0.7}
            />
            {/* Valid move dot indicator */}
            {state === "valid" && (
              <mesh position={[0, 0.075, 0]}>
                <cylinderGeometry args={[0.13, 0.13, 0.025, 24]} />
                <meshStandardMaterial
                  color="#22c55e"
                  emissive="#22c55e"
                  emissiveIntensity={0.55}
                  metalness={0.1}
                  roughness={0.5}
                />
              </mesh>
            )}
          </mesh>
        );
      })}
    </>
  );
});
