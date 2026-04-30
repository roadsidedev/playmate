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

// Pawn: base + narrow waist + neck, topped with explicit sphere
const PAWN_PROFILE = pts([
  [0, 0], [0.25, 0], [0.27, 0.02], [0.21, 0.08],
  [0.11, 0.20], [0.09, 0.28], [0.13, 0.34], [0.14, 0.40],
  [0.09, 0.44], [0.07, 0.48], [0, 0.50],
]);

// Rook: flat-topped cylinder with recessed mid, topped with explicit battlements
const ROOK_PROFILE = pts([
  [0, 0], [0.27, 0], [0.29, 0.02], [0.23, 0.08],
  [0.14, 0.22], [0.13, 0.36], [0.23, 0.41],
  [0.23, 0.56], [0.24, 0.60], [0.24, 0.62], [0, 0.62],
]);

// Knight: base + neck, head is explicit mesh for side-profile silhouette
const KNIGHT_PROFILE = pts([
  [0, 0], [0.27, 0], [0.29, 0.02], [0.22, 0.08],
  [0.14, 0.22], [0.15, 0.34], [0.19, 0.40],
  [0.16, 0.46], [0.12, 0.52], [0, 0.54],
]);

// Bishop: tapered body + neck, topped with orb + torus slit
const BISHOP_PROFILE = pts([
  [0, 0], [0.26, 0], [0.28, 0.02], [0.21, 0.08],
  [0.11, 0.22], [0.08, 0.36], [0.14, 0.44],
  [0.14, 0.52], [0.09, 0.60], [0.05, 0.68], [0, 0.70],
]);

// Queen: hourglass body, topped with orb finial
const QUEEN_PROFILE = pts([
  [0, 0], [0.28, 0], [0.30, 0.02], [0.22, 0.08],
  [0.12, 0.22], [0.09, 0.34], [0.18, 0.43],
  [0.18, 0.51], [0.22, 0.57], [0.19, 0.63],
  [0.15, 0.68], [0.19, 0.73], [0.13, 0.77],
  [0.06, 0.80], [0, 0.82],
]);

// King: broad body, topped with explicit cross
const KING_PROFILE = pts([
  [0, 0], [0.28, 0], [0.30, 0.02], [0.22, 0.08],
  [0.13, 0.22], [0.10, 0.36], [0.19, 0.45],
  [0.19, 0.53], [0.24, 0.59], [0.20, 0.64],
  [0.15, 0.69], [0.11, 0.74], [0.11, 0.80], [0, 0.80],
]);

const PROFILES: Record<ChessPieceType, THREE.Vector2[]> = {
  [ChessPieceType.PAWN]: PAWN_PROFILE,
  [ChessPieceType.ROOK]: ROOK_PROFILE,
  [ChessPieceType.KNIGHT]: KNIGHT_PROFILE,
  [ChessPieceType.BISHOP]: BISHOP_PROFILE,
  [ChessPieceType.QUEEN]: QUEEN_PROFILE,
  [ChessPieceType.KING]: KING_PROFILE,
};

const LATHE_SEGMENTS = 48;
const BASE_Y = 0.06;
const HOVER_LIFT = 0.28;

function pieceColors(color: PlayerColor) {
  return color === PlayerColor.RED
    ? { base: "#8b1010", emissiveSelected: "#ff4040", emissiveCheck: "#ff2200" }
    : { base: "#1a3a9a", emissiveSelected: "#4477ff", emissiveCheck: "#ff2200" };
}

// ── Extra geometry per piece type ──────────────────────────────────────────────

function PawnExtras({ base, emissive, emissiveIntensity }: { base: string; emissive: string; emissiveIntensity: number }) {
  return (
    <mesh position={[0, 0.57, 0]} castShadow>
      <sphereGeometry args={[0.11, 16, 16]} />
      <meshStandardMaterial color={base} emissive={emissive} emissiveIntensity={emissiveIntensity} metalness={0.65} roughness={0.25} envMapIntensity={1.1} />
    </mesh>
  );
}

function RookExtras({ base, emissive, emissiveIntensity }: { base: string; emissive: string; emissiveIntensity: number }) {
  const mat = <meshStandardMaterial color={base} emissive={emissive} emissiveIntensity={emissiveIntensity} metalness={0.65} roughness={0.25} envMapIntensity={1.1} />;
  const positions: [number, number, number][] = [
    [ 0.15, 0.69, 0.15],
    [-0.15, 0.69, 0.15],
    [ 0.15, 0.69,-0.15],
    [-0.15, 0.69,-0.15],
  ];
  return (
    <>
      {positions.map((pos, i) => (
        <mesh key={i} position={pos} castShadow>
          <boxGeometry args={[0.08, 0.11, 0.08]} />
          {mat}
        </mesh>
      ))}
    </>
  );
}

function KnightExtras({ base, emissive, emissiveIntensity }: { base: string; emissive: string; emissiveIntensity: number }) {
  const mat = <meshStandardMaterial color={base} emissive={emissive} emissiveIntensity={emissiveIntensity} metalness={0.65} roughness={0.25} envMapIntensity={1.1} />;
  return (
    <>
      {/* Forward-leaning head — elongated sphere tilted to create horse-head silhouette */}
      <mesh
        position={[0.03, 0.65, 0.02]}
        rotation={[-0.28, 0, 0.16]}
        scale={[1, 1.32, 0.82]}
        castShadow
      >
        <sphereGeometry args={[0.15, 18, 14]} />
        {mat}
      </mesh>
      {/* Snout/muzzle — projects forward for side-profile recognition */}
      <mesh
        position={[0.03, 0.56, 0.10]}
        rotation={[-0.18, 0, 0.1]}
        castShadow
      >
        <boxGeometry args={[0.10, 0.08, 0.13]} />
        {mat}
      </mesh>
    </>
  );
}

function BishopExtras({ base, emissive, emissiveIntensity }: { base: string; emissive: string; emissiveIntensity: number }) {
  const mat = <meshStandardMaterial color={base} emissive={emissive} emissiveIntensity={emissiveIntensity} metalness={0.65} roughness={0.25} envMapIntensity={1.1} />;
  return (
    <>
      {/* Orb finial */}
      <mesh position={[0, 0.77, 0]} castShadow>
        <sphereGeometry args={[0.07, 14, 14]} />
        {mat}
      </mesh>
      {/* Slit ring — the bishop's distinctive collar */}
      <mesh position={[0, 0.74, 0]}>
        <torusGeometry args={[0.055, 0.013, 8, 20]} />
        {mat}
      </mesh>
    </>
  );
}

function QueenExtras({ base, emissive, emissiveIntensity }: { base: string; emissive: string; emissiveIntensity: number }) {
  return (
    <mesh position={[0, 0.87, 0]} castShadow>
      <sphereGeometry args={[0.065, 14, 14]} />
      <meshStandardMaterial color={base} emissive={emissive} emissiveIntensity={emissiveIntensity} metalness={0.65} roughness={0.25} envMapIntensity={1.1} />
    </mesh>
  );
}

function KingExtras({ base, emissive, emissiveIntensity }: { base: string; emissive: string; emissiveIntensity: number }) {
  const mat = <meshStandardMaterial color={base} emissive={emissive} emissiveIntensity={emissiveIntensity} metalness={0.70} roughness={0.22} envMapIntensity={1.2} />;
  return (
    <>
      <mesh position={[0, 0.89, 0]} castShadow>
        <boxGeometry args={[0.22, 0.065, 0.065]} />
        {mat}
      </mesh>
      <mesh position={[0, 0.87, 0]} castShadow>
        <boxGeometry args={[0.065, 0.18, 0.065]} />
        {mat}
      </mesh>
    </>
  );
}

// ── Main piece component ───────────────────────────────────────────────────────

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

  useEffect(() => {
    return () => {
      document.body.style.cursor = "auto";
    };
  }, []);

  useFrame(() => {
    if (!groupRef.current) return;
    const currentY = groupRef.current.position.y;
    if (Math.abs(currentY - targetY.current) < 0.001) return;
    groupRef.current.position.y = THREE.MathUtils.lerp(
      currentY,
      targetY.current,
      0.12
    );
  });

  const emissive = isInCheck ? emissiveCheck : (isSelected || isPending) ? emissiveSelected : "#000000";
  const emissiveIntensity = isInCheck ? 0.65 : (isSelected || isPending || isHovered) ? 0.35 : 0;

  // Deeper metalness/roughness → solid cast-metal look
  const isRed = color === PlayerColor.RED;
  const metalness = isRed ? 0.60 : 0.75;
  const roughness = isRed ? 0.30 : 0.20;
  const envMapIntensity = isRed ? 1.0 : 1.3;

  const profile = PROFILES[type];

  return (
    <group
      ref={groupRef}
      position={[worldX, BASE_Y, worldZ]}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      onPointerEnter={(e) => { e.stopPropagation(); setIsHovered(true); document.body.style.cursor = "pointer"; }}
      onPointerLeave={() => { setIsHovered(false); document.body.style.cursor = "auto"; }}
    >
      {/* Lathe body */}
      <mesh castShadow>
        <latheGeometry args={[profile, LATHE_SEGMENTS]} />
        <meshStandardMaterial
          color={base}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
          metalness={metalness}
          roughness={roughness}
          envMapIntensity={envMapIntensity}
        />
      </mesh>

      {/* Piece-specific detail geometry */}
      {type === ChessPieceType.PAWN && (
        <PawnExtras base={base} emissive={emissive} emissiveIntensity={emissiveIntensity} />
      )}
      {type === ChessPieceType.ROOK && (
        <RookExtras base={base} emissive={emissive} emissiveIntensity={emissiveIntensity} />
      )}
      {type === ChessPieceType.KNIGHT && (
        <KnightExtras base={base} emissive={emissive} emissiveIntensity={emissiveIntensity} />
      )}
      {type === ChessPieceType.BISHOP && (
        <BishopExtras base={base} emissive={emissive} emissiveIntensity={emissiveIntensity} />
      )}
      {type === ChessPieceType.QUEEN && (
        <QueenExtras base={base} emissive={emissive} emissiveIntensity={emissiveIntensity} />
      )}
      {type === ChessPieceType.KING && (
        <KingExtras base={base} emissive={emissive} emissiveIntensity={emissiveIntensity} />
      )}
    </group>
  );
});
