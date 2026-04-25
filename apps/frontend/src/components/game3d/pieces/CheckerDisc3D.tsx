"use client";

import { memo, useRef, useState, useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { PieceType, PlayerColor } from "@playmate/shared-types";

const BASE_Y = 0.06;
const DISC_H = 0.16;
const HOVER_LIFT = 0.18;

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

  useFrame((state) => {
    if (!groupRef.current) return;
    groupRef.current.position.y = THREE.MathUtils.lerp(
      groupRef.current.position.y,
      targetY.current,
      0.12
    );
    if (rimMatRef.current && mustCapture) {
      rimMatRef.current.emissiveIntensity = 0.45 + 0.4 * Math.sin(state.clock.elapsedTime * 5);
    } else if (rimMatRef.current) {
      rimMatRef.current.emissiveIntensity = 0;
    }
  });

  const emissive = isSelected || isPending ? emissiveSelected : mustCapture ? "#ffd700" : "#000000";
  const emissiveIntensity = (isSelected || isPending || isHovered) ? 0.35 : 0;

  return (
    <group
      ref={groupRef}
      position={[worldX, BASE_Y, worldZ]}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      onPointerEnter={(e) => { e.stopPropagation(); setIsHovered(true); document.body.style.cursor = "pointer"; }}
      onPointerLeave={() => { setIsHovered(false); document.body.style.cursor = "auto"; }}
    >
      {/* Main disc body */}
      <mesh castShadow>
        <cylinderGeometry args={[0.33, 0.36, DISC_H, 32]} />
        <meshStandardMaterial
          color={base}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
          metalness={0.2}
          roughness={0.45}
        />
      </mesh>

      {/* Top specular highlight */}
      <mesh position={[0, DISC_H / 2 + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.26, 32]} />
        <meshStandardMaterial
          color={color === PlayerColor.RED ? "#ff8888" : "#88aaff"}
          transparent
          opacity={0.25}
          metalness={0}
          roughness={0.1}
        />
      </mesh>

      {/* Rim ring — pulses gold when mustCapture */}
      <mesh position={[0, DISC_H / 2 + 0.005, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.34, 0.025, 8, 32]} />
        <meshStandardMaterial
          ref={rimMatRef}
          color={mustCapture ? "#ffd700" : rim}
          emissive={mustCapture ? "#ffd700" : "#000000"}
          emissiveIntensity={0}
          metalness={0.5}
          roughness={0.3}
        />
      </mesh>

      {/* King: second gold disc on top */}
      {isKing && (
        <>
          <mesh position={[0, DISC_H, 0]} castShadow>
            <cylinderGeometry args={[0.25, 0.27, 0.10, 32]} />
            <meshStandardMaterial
              color="#facc15"
              emissive="#facc15"
              emissiveIntensity={0.25}
              metalness={0.55}
              roughness={0.3}
            />
          </mesh>
          {/* Crown ring */}
          <mesh position={[0, DISC_H + 0.105, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.19, 0.025, 8, 16]} />
            <meshStandardMaterial
              color="#facc15"
              emissive="#facc15"
              emissiveIntensity={0.45}
              metalness={0.65}
              roughness={0.2}
            />
          </mesh>
        </>
      )}
    </group>
  );
});
