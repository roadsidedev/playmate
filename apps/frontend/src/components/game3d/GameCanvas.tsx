"use client";

import { Canvas, useThree } from "@react-three/fiber";
import { Suspense, ReactNode, useEffect } from "react";
import * as THREE from "three";
import { useThemeStore } from "@/stores/themeStore";

function CameraController() {
  const { camera, size } = useThree();

  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const isMobile = size.width < 600;
    cam.position.set(0, isMobile ? 10 : 12, isMobile ? 8 : 9);
    cam.fov = isMobile ? 55 : 48;
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
  }, [camera, size.width]);

  return null;
}

export function GameCanvas({ children }: { children: ReactNode }) {
  const theme = useThemeStore(s => s.theme);
  // Subtle tinted background that matches the page theme
  const bgColor = theme === "dark" ? "#0d1520" : "#d8e4f0";

  return (
    <div style={{ width: "100%", aspectRatio: "1 / 1", borderRadius: "12px", overflow: "hidden" }}>
      <Canvas
        shadows
        camera={{ position: [0, 12, 9], fov: 48, near: 0.1, far: 100 }}
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: false }}
        style={{ background: bgColor }}
      >
        <CameraController />
        <ambientLight intensity={theme === "dark" ? 0.4 : 0.6} />
        <directionalLight
          position={[5, 12, 6]}
          intensity={theme === "dark" ? 1.3 : 1.6}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-left={-12}
          shadow-camera-right={12}
          shadow-camera-top={12}
          shadow-camera-bottom={-12}
          shadow-bias={-0.001}
        />
        <pointLight position={[-4, 3, 6]} intensity={0.5} color="#ffaa44" />
        <pointLight position={[4, 8, -5]} intensity={0.3} color="#4466ff" />
        <Suspense fallback={null}>{children}</Suspense>
      </Canvas>
    </div>
  );
}
