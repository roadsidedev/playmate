"use client";

import { memo, useRef, useState, useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { PieceType, PlayerColor } from "@playmate/shared-types";

const BASE_Y = 0.06;
const DISC_H = 0.22;      // up from 0.16 — more physical thickness
const HOVER_LIFT = 0.28;  // up from 0.18 — more dramatic elevation

function discColors(color: PlayerColor) {
  return color === PlayerColor.RED
    ? { base: "#dc2626", rim: "#ef4444", emissiveSelected: "#ff6666" }
    : { base: "#2563eb", rim: "#3b82f6", emissiveSelected: "#6699ff" };
}

interface CheckerDisc3DProps {
  color: PlayerColor;
  type: PieceType;
  row: number;
  col: number;
  boardSize: number;
  isSelected: boolean;
  isPending: boolean;
  mustCapture: boolean;
  onClick: () => void;
}

export const CheckerDisc3D = memo(function CheckerDisc3D({
  color,
  type,
  row,
  col,
  boardSize,
  isSelected,
  isPending,
  mustCapture,
  onClick,
}: CheckerDisc3DProps) {
  const N = boardSize;
  const worldX = col - (N - 1) / 2;
  const worldZ = (N - 1) / 2 - row;

  const groupRef = useRef<THREE.Group>(null);
  const rimMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const [isHovered, setIsHovered] = useState(false);
  const targetY = useRef(BASE_Y);

  const isKing = type === PieceType.KING;
  const { base, rim, emissiveSelected } = discColors(color);
  const lifted = isHovered || isSelected || isPending;

  useEffect(() => {
    targetY.current = lifted ? BASE_Y + HOVER_LIFT : BASE_Y;
  }, [lifted]);

  useEffect(() => {
    return () => {
      document.body.style.cursor = "auto";
    };
  }, []);

  useFrame((state) => {
    if (!groupRef.current) return;
    const currentY = groupRef.current.position.y;
    const needsLerp = Math.abs(currentY - targetY.current) >= 0.001;
    if (needsLerp) {
      groupRef.current.position.y = THREE.MathUtils.lerp(
        currentY,
        targetY.current,
        0.12
      );
    }
    if (rimMatRef.current && mustCapture) {
      rimMatRef.current.emissiveIntensity = 0.45 + 0.4 * Math.sin(state.clock.elapsedTime * 5);
    } else if (rimMatRef.current && needsLerp) {
      rimMatRef.current.emissiveIntensity = 0;
    }
  });

  const emissive = isSelected || isPending ? emissiveSelected : mustCapture ? "#ffd700" : "#000000";
  const emissiveIntensity = (isSelected || isPending || isHovered) ? 0.35 : 0;

  const crownTop = DISC_H / 2;

  return (
    <group
      ref={groupRef}
      position={[worldX, BASE_Y, worldZ]}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      onPointerEnter={(e) => { e.stopPropagation(); setIsHovered(true); document.body.style.cursor = "pointer"; }}
      onPointerLeave={() => { setIsHovered(false); document.body.style.cursor = "auto"; }}
    >
      {/* Main disc body — thicker, tapered for visual weight */}
      <mesh castShadow>
        <cylinderGeometry args={[0.34, 0.38, DISC_H, 48]} />
        <meshStandardMaterial
          color={base}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
          metalness={0.35}
          roughness={0.35}
          envMapIntensity={0.7}
        />
      </mesh>

      {/* Beveled base edge — grounding torus that catches light */}
      <mesh position={[0, -DISC_H / 2 + 0.008, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[0.37, 0.022, 12, 48]} />
        <meshStandardMaterial
          color={base}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity * 0.4}
          metalness={0.45}
          roughness={0.28}
          envMapIntensity={0.9}
        />
      </mesh>

      {/* Top rim ring — metallic accent, pulses gold on mustCapture */}
      <mesh position={[0, crownTop + 0.005, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.34, 0.026, 10, 48]} />
        <meshStandardMaterial
          ref={rimMatRef}
          color={mustCapture ? "#ffd700" : rim}
          emissive={mustCapture ? "#ffd700" : "#000000"}
          emissiveIntensity={0}
          metalness={0.65}
          roughness={0.22}
          envMapIntensity={1.1}
        />
      </mesh>

      {/* King: stacked-ring crown — 3 concentric rings shrinking upward */}
      {isKing && (
        <>
          {/* Gold base cap */}
          <mesh position={[0, crownTop + 0.04, 0]} castShadow>
            <cylinderGeometry args={[0.26, 0.28, 0.065, 48]} />
            <meshStandardMaterial
              color="#facc15"
              emissive="#facc15"
              emissiveIntensity={0.28}
              metalness={0.72}
              roughness={0.18}
              envMapIntensity={1.2}
            />
          </mesh>
          {/* Ring 1 — widest, lowest */}
          <mesh position={[0, crownTop + 0.10, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.21, 0.030, 14, 36]} />
            <meshStandardMaterial
              color="#facc15"
              emissive="#facc15"
              emissiveIntensity={0.35}
              metalness={0.72}
              roughness={0.16}
              envMapIntensity={1.3}
            />
          </mesh>
          {/* Ring 2 — middle */}
          <mesh position={[0, crownTop + 0.17, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.155, 0.026, 12, 32]} />
            <meshStandardMaterial
              color="#facc15"
              emissive="#facc15"
              emissiveIntensity={0.42}
              metalness={0.72}
              roughness={0.15}
              envMapIntensity={1.3}
            />
          </mesh>
          {/* Ring 3 — top, narrowest, brightest */}
          <mesh position={[0, crownTop + 0.235, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.095, 0.022, 10, 28]} />
            <meshStandardMaterial
              color="#facc15"
              emissive="#facc15"
              emissiveIntensity={0.50}
              metalness={0.72}
              roughness={0.14}
              envMapIntensity={1.4}
            />
          </mesh>
        </>
      )}
    </group>
  );
});
