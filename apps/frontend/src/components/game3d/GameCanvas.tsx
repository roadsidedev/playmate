"use client";

import { Canvas, useThree } from "@react-three/fiber";
import { Suspense, ReactNode, useEffect } from "react";
import { Environment, SoftShadows } from "@react-three/drei";
import * as THREE from "three";
import { useThemeStore } from "@/stores/themeStore";

function CameraController() {
  const { camera, size } = useThree();

  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const isMobile = size.width < 600;
    cam.position.set(0, isMobile ? 7.5 : 8.5, isMobile ? 10 : 11);
    cam.fov = isMobile ? 60 : 55;
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
  }, [camera, size.width]);

  return null;
}

export function GameCanvas({ children }: { children: ReactNode }) {
  const theme = useThemeStore(s => s.theme);
  const isDark = theme === "dark";
  const bgColor = isDark ? "#0d1520" : "#d8e4f0";

  return (
    <div style={{ width: "100%", aspectRatio: "1 / 1", borderRadius: "12px", overflow: "hidden" }}>
      <Canvas
        shadows
        camera={{ position: [0, 8.5, 11], fov: 55, near: 0.1, far: 100 }}
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: false }}
        style={{ background: bgColor }}
      >
        <CameraController />

        <SoftShadows size={25} samples={16} focus={0.5} />

        {/* Very low ambient — just enough to see into pure shadows */}
        <ambientLight intensity={isDark ? 0.12 : 0.18} />

        {/* Hemisphere fill: warm ground, cool sky — replaces flat ambient fill */}
        <hemisphereLight
          args={["#b0c8e8", "#332211", 0.35]}
        />

        {/* Main key light — angled from top-left, casts shadows */}
        <directionalLight
          position={[6, 14, 8]}
          intensity={isDark ? 2.2 : 2.8}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-left={-12}
          shadow-camera-right={12}
          shadow-camera-top={12}
          shadow-camera-bottom={-12}
          shadow-bias={-0.0005}
        />

        {/* Warm front-fill — softens shadow side of pieces */}
        <pointLight position={[-5, 6, 7]} intensity={0.8} color="#ffcc88" />

        {/* Cool rim/back light — separates pieces from board */}
        <pointLight position={[5, 10, -6]} intensity={0.4} color="#8899ff" />

        {/* HDRI-like environment for PBR specular/metalness */}
        <Environment preset="warehouse" />

        <Suspense fallback={null}>{children}</Suspense>
      </Canvas>
    </div>
  );
}
