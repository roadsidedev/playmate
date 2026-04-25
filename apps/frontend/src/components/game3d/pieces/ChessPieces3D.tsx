"use client";

import { memo, useRef, useState, useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { ChessPieceType, PlayerColor } from "@playmate/shared-types";

// ── Piece profiles ─────────────────────────────────────────────────────────────
// Each profile is a cross-section revolved around Y axis.
// Points: [radius, height] — must start/end at radius=0 to close top/bottom caps.

function pts(pairs: [number, number][]): THREE.Vector2[] {
  return pairs.map(([r, h]) => new THREE.Vector2(r, h));
}

const PROFILES: Record<ChessPieceType, THREE.Vector2[]> = {
  [ChessPieceType.PAWN]: pts([
    [0, 0], [0.24, 0], [0.26, 0.02], [0.20, 0.07],
    [0.10, 0.20], [0.09, 0.28], [0.17, 0.35], [0.20, 0.42],
    [0.16, 0.49], [0.08, 0.53], [0, 0.54],
  ]),
  [ChessPieceType.ROOK]: pts([
    [0, 0], [0.26, 0], [0.28, 0.02], [0.22, 0.08],
    [0.13, 0.22], [0.12, 0.36], [0.22, 0.40],
    [0.22, 0.55], [0.26, 0.55], [0.26, 0.62], [0, 0.62],
  ]),
  [ChessPieceType.KNIGHT]: pts([
    [0, 0], [0.26, 0], [0.28, 0.02], [0.20, 0.08],
    [0.13, 0.22], [0.15, 0.34], [0.21, 0.42],
    [0.18, 0.52], [0.16, 0.60], [0.10, 0.68],
    [0.13, 0.73], [0.08, 0.77], [0, 0.79],
  ]),
  [ChessPieceType.BISHOP]: pts([
    [0, 0], [0.25, 0], [0.27, 0.02], [0.20, 0.08],
    [0.10, 0.22], [0.07, 0.36], [0.13, 0.43],
    [0.14, 0.52], [0.08, 0.60], [0.06, 0.68],
    [0.08, 0.72], [0.03, 0.76], [0, 0.78],
  ]),
  [ChessPieceType.QUEEN]: pts([
    [0, 0], [0.27, 0], [0.29, 0.02], [0.21, 0.08],
    [0.11, 0.22], [0.08, 0.34], [0.17, 0.42],
    [0.17, 0.50], [0.21, 0.56], [0.18, 0.62],
    [0.15, 0.66], [0.18, 0.71], [0.13, 0.75],
    [0.06, 0.79], [0, 0.81],
  ]),
  [ChessPieceType.KING]: pts([
    [0, 0], [0.27, 0], [0.29, 0.02], [0.21, 0.08],
    [0.12, 0.22], [0.09, 0.36], [0.18, 0.44],
    [0.18, 0.52], [0.23, 0.58], [0.19, 0.63],
    [0.14, 0.68], [0.10, 0.73], [0.10, 0.80], [0, 0.80],
  ]),
};

const LATHE_SEGMENTS = 32;
const BASE_Y = 0.06;   // top surface of tile (tile height 0.12, centered at 0, top = 0.06)
const HOVER_LIFT = 0.18;

function pieceColors(color: PlayerColor) {
  return color === PlayerColor.RED
    ? { base: "#dc2626", emissiveSelected: "#ff6060", emissiveCheck: "#ff2200" }
    : { base: "#2563eb", emissiveSelected: "#6699ff", emissiveCheck: "#ff2200" };
}

interface ChessPiece3DProps {
  type: ChessPieceType;
  color: PlayerColor;
  row: number;
  col: number;
  boardSize: number;
  isSelected: boolean;
  isPending: boolean;
  isInCheck: boolean;
  onClick: () => void;
}

export const ChessPiece3D = memo(function ChessPiece3D({
  type,
  color,
  row,
  col,
  boardSize,
  isSelected,
  isPending,
  isInCheck,
  onClick,
}: ChessPiece3DProps) {
  const N = boardSize;
  const worldX = col - (N - 1) / 2;
  const worldZ = (N - 1) / 2 - row;

  const groupRef = useRef<THREE.Group>(null);
  const [isHovered, setIsHovered] = useState(false);
  const targetY = useRef(BASE_Y);

  const { base, emissiveSelected, emissiveCheck } = pieceColors(color);
  const lifted = isHovered || isSelected || isPending;

  useEffect(() => {
    targetY.current = lifted ? BASE_Y + HOVER_LIFT : BASE_Y;
  }, [lifted]);

  useFrame(() => {
    if (!groupRef.current) return;
    groupRef.current.position.y = THREE.MathUtils.lerp(
      groupRef.current.position.y,
      targetY.current,
      0.12
    );
  });

  const emissive = isInCheck ? emissiveCheck : (isSelected || isPending) ? emissiveSelected : "#000000";
  const emissiveIntensity = isInCheck ? 0.65 : (isSelected || isPending || isHovered) ? 0.35 : 0;
  const profile = PROFILES[type];

  return (
    <group
      ref={groupRef}
      position={[worldX, BASE_Y, worldZ]}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      onPointerEnter={(e) => { e.stopPropagation(); setIsHovered(true); document.body.style.cursor = "pointer"; }}
      onPointerLeave={() => { setIsHovered(false); document.body.style.cursor = "auto"; }}
    >
      {/* Main lathe body */}
      <mesh castShadow>
        <latheGeometry args={[profile, LATHE_SEGMENTS]} />
        <meshStandardMaterial
          color={base}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
          metalness={0.2}
          roughness={0.5}
        />
      </mesh>

      {/* King cross — horizontal bar */}
      {type === ChessPieceType.KING && (
        <>
          <mesh position={[0, 0.87, 0]} castShadow>
            <boxGeometry args={[0.16, 0.055, 0.055]} />
            <meshStandardMaterial
              color={base}
              emissive={emissive}
              emissiveIntensity={emissiveIntensity}
              metalness={0.3}
              roughness={0.4}
            />
          </mesh>
          <mesh position={[0, 0.85, 0]} castShadow>
            <boxGeometry args={[0.055, 0.14, 0.055]} />
            <meshStandardMaterial
              color={base}
              emissive={emissive}
              emissiveIntensity={emissiveIntensity}
              metalness={0.3}
              roughness={0.4}
            />
          </mesh>
        </>
      )}
    </group>
  );
});
