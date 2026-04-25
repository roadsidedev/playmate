"use client";

import { memo, useMemo } from "react";
import { Move, Position } from "@playmate/shared-types";
import { useThemeStore } from "@/stores/themeStore";

type SquareState = "selected" | "valid" | "pending" | "lastFrom" | "lastTo" | null;

interface Board3DProps {
  boardSize: number;
  selectedSquare: Position | null;
  validMoves: Position[];
  lastMove: Move | null;
  pendingMove: Move | null;
  onSquareClick: (pos: Position) => void;
}

const PALETTES = {
  light: {
    tileLight: "#dce5f0",
    tileDark: "#3d5573",
    frame: "#1e2d40",
    frameTrim: "#2a3f58",
    lastMoveDark: "#5c4010",
    lastMoveLight: "#b8860b",
  },
  dark: {
    tileLight: "#4a5e75",
    tileDark: "#182436",
    frame: "#080f1a",
    frameTrim: "#152030",
    lastMoveDark: "#3d2a08",
    lastMoveLight: "#8a6208",
  },
} as const;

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

  const theme = useThemeStore(s => s.theme);
  const pal = PALETTES[theme] ?? PALETTES.dark;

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
      {/* Board frame — thicker for more physical presence */}
      <mesh position={[0, -0.19, 0]} receiveShadow>
        <boxGeometry args={[frameW, 0.28, frameD]} />
        <meshStandardMaterial
          color={pal.frame}
          metalness={0.65}
          roughness={0.45}
          envMapIntensity={0.8}
        />
      </mesh>

      {/* Chamfer ledge — beveled edge accent */}
      <mesh position={[0, -0.04, 0]}>
        <boxGeometry args={[frameW - 0.12, 0.04, frameD - 0.12]} />
        <meshStandardMaterial
          color={pal.frameTrim}
          metalness={0.85}
          roughness={0.2}
          envMapIntensity={1.2}
        />
      </mesh>

      {/* Frame metallic trim strip */}
      <mesh position={[0, -0.03, 0]}>
        <boxGeometry args={[frameW - 0.02, 0.025, frameD - 0.02]} />
        <meshStandardMaterial
          color={pal.frameTrim}
          metalness={0.85}
          roughness={0.2}
          envMapIntensity={1.2}
        />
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
            color = isDark ? pal.lastMoveDark : pal.lastMoveLight;
            emissive = "#f59e0b";
            emissiveIntensity = 0.25;
            break;
          default:
            color = isDark ? pal.tileDark : pal.tileLight;
            emissive = "#000000";
            emissiveIntensity = 0;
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
              metalness={0.18}
              roughness={0.55}
              envMapIntensity={0.6}
            />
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
