"use client";

import { Canvas, useThree, useFrame, invalidate } from "@react-three/fiber";
import { Suspense, ReactNode, useEffect, useRef, useState } from "react";
import { Environment } from "@react-three/drei";
import * as THREE from "three";
import { useThemeStore } from "@/stores/themeStore";

function getThemeBackgroundColor(): string {
  if (typeof document === "undefined") return "#0f0d0b";
  const style = getComputedStyle(document.documentElement);
  const val = style.getPropertyValue("--surface-base").trim();
  if (val) return val;
  const isDark = document.documentElement.dataset.theme === "dark";
  return isDark ? "oklch(0.14 0.012 55)" : "oklch(0.98 0.005 55)";
}

function CameraController() {
  const { camera, size } = useThree();

  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const isMobile = size.width < 600;
    cam.up.set(0, 0, -1);
    cam.position.set(0, isMobile ? 10 : 12, 0);
    cam.fov = isMobile ? 49 : 41;
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
  }, [camera, size.width]);

  return null;
}

function WebGLCleanup() {
  const { gl } = useThree();

  useEffect(() => {
    return () => {
      gl.dispose();
      gl.forceContextLoss();
    };
  }, [gl]);

  return null;
}

function AnimationDriver() {
  useFrame(() => {
    invalidate();
  });
  return null;
}

export function GameCanvas({ children }: { children: ReactNode }) {
  const theme = useThemeStore(s => s.theme);
  const containerRef = useRef<HTMLDivElement>(null);
  const [bgColor, setBgColor] = useState("#0f0d0b");

  useEffect(() => {
    setBgColor(getThemeBackgroundColor());
  }, [theme]);

  return (
    <div ref={containerRef} style={{ width: "100%", aspectRatio: "1 / 1", borderRadius: "12px", overflow: "hidden" }}>
      <Canvas
        shadows
        frameloop="demand"
        camera={{ position: [0, 12, 0], fov: 41, near: 0.1, far: 100 }}
        dpr={[1, 2]}
        gl={{
          antialias: true,
          alpha: false,
          shadowMap: {
            type: THREE.PCFShadowMap,
          },
        }}
        style={{ background: bgColor }}
      >
        <CameraController />
        <WebGLCleanup />
        <AnimationDriver />

        <ambientLight intensity={theme === "dark" ? 0.35 : 0.45} />

        <hemisphereLight
          args={["#b0c8e8", "#332211", 0.35]}
        />

        <directionalLight
          position={[6, 14, 8]}
          intensity={theme === "dark" ? 2.2 : 2.8}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-left={-12}
          shadow-camera-right={12}
          shadow-camera-top={12}
          shadow-camera-bottom={-12}
          shadow-bias={-0.0005}
        />

        <pointLight position={[-5, 6, 7]} intensity={0.8} color="#ffcc88" />

        <pointLight position={[5, 10, -6]} intensity={0.4} color="#8899ff" />

        <Suspense fallback={null}>
          <Environment preset="warehouse" />
          {children}
        </Suspense>
      </Canvas>
    </div>
  );
}
