"use client";

import { useEffect, useRef, useCallback } from "react";
import { useAudioAnalyser } from "@/components/BackgroundMusic";
import { cn } from "@/lib/utils";

/* ── Types ─────────────────────────────────────────────────────────────── */

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  mass: number;
  hue: number;
  saturation: number;
  lightness: number;
  opacity: number;
  pulsePhase: number;
  pulseSpeed: number;
}

interface PhysicsWallpaperProps {
  className?: string;
  particleCount?: number;
}

/* ── Constants ─────────────────────────────────────────────────────────── */

// Warm brown / amber palette that matches PlayMate's brand
const BASE_HUE = 28; // brownish
const HUE_VARIANCE = 18; // ±18 degrees for warm variation

// Physics parameters — tuned for ambient, calming motion
const FRICTION = 0.998; // gentle drag — particles coast longer for smooth drift
const BOUNCE = 0.85; // wall collision elasticity
const MIN_SPEED = 0.06; // barely-perceptible idle drift
const MAX_SPEED = 1.5; // slow, ambient top speed (was 3.5)
const AUDIO_BOOST_MULTIPLIER = 2.0; // restrained audio reactivity (was 4.0)
const AUDIO_SMOOTHING = 0.3; // lerp factor for audio→velocity mapping

/* ── Component ─────────────────────────────────────────────────────────── */

export function PhysicsWallpaper({ className, particleCount = 60 }: PhysicsWallpaperProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animFrameRef = useRef<number>(0);
  const particlesRef = useRef<Particle[]>([]);
  const analyserDataRef = useRef<Uint8Array | null>(null);
  const dimensionsRef = useRef({ w: 0, h: 0 });
  const lastTimeRef = useRef(0);

  const { analyser, isPlaying } = useAudioAnalyser();

  // Initialise particles spread across the canvas
  const initParticles = useCallback((w: number, h: number) => {
    const particles: Particle[] = [];
    for (let i = 0; i < particleCount; i++) {
      const radius = 2 + Math.random() * 4;
      // Mass scales with radius squared (area-based)
      const mass = radius * radius;
      const angle = Math.random() * Math.PI * 2;
      const speed = MIN_SPEED + Math.random() * (MAX_SPEED - MIN_SPEED);

      particles.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius,
        mass,
        hue: BASE_HUE + (Math.random() - 0.5) * HUE_VARIANCE,
        saturation: 40 + Math.random() * 25,
        lightness: 50 + Math.random() * 20,
        opacity: 0.03 + Math.random() * 0.07,
        pulsePhase: Math.random() * Math.PI * 2,
        pulseSpeed: 0.3 + Math.random() * 0.8,
      });
    }
    particlesRef.current = particles;
    analyserDataRef.current = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
  }, [particleCount, analyser]);

  // Read the current average frequency energy from the analyser
  const getAudioEnergy = useCallback((): { bass: number; mid: number; high: number } => {
    const data = analyserDataRef.current;
    if (!data || !analyser || !isPlaying) {
      return { bass: 0, mid: 0, high: 0 };
    }
    analyser.getByteFrequencyData(data as Uint8Array<ArrayBuffer>);

    // Split into bands: bass (0-20%), mid (20-60%), high (60-100%)
    const len = data.length;
    const bassEnd = Math.floor(len * 0.2);
    const midEnd = Math.floor(len * 0.6);

    let bassSum = 0, midSum = 0, highSum = 0;
    for (let i = 0; i < len; i++) {
      const v = data[i] / 255; // normalise 0–1
      if (i < bassEnd) bassSum += v;
      else if (i < midEnd) midSum += v;
      else highSum += v;
    }

    return {
      bass: bassSum / bassEnd,
      mid: midSum / (midEnd - bassEnd),
      high: highSum / (len - midEnd),
    };
  }, [analyser, isPlaying]);

  // Main animation loop
  const animate = useCallback((time: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { w, h } = dimensionsRef.current;
    const dt = lastTimeRef.current ? Math.min((time - lastTimeRef.current) / 1000, 0.05) : 0.016; // cap at ~60fps
    lastTimeRef.current = time;

    // Read audio energy
    const audio = getAudioEnergy();

    // Compute a single scalar "intensity" for velocity amplification
    const intensity = audio.bass * 0.5 + audio.mid * 0.3 + audio.high * 0.2;
    const speedFactor = 1 + intensity * AUDIO_BOOST_MULTIPLIER;

    // Clear with a very subtle warm translucent background
    ctx.fillStyle = "rgba(139, 69, 19, 0.02)"; // barely-there warm brown tint
    ctx.fillRect(0, 0, w, h);

    const particles = particlesRef.current;

    for (const p of particles) {
      // ── 1. Audio reactive force ──
      // Bass pushes particles outward from centre; mids create swirl;
      // highs add jitter. The force is applied proportionally to each
      // particle's position relative to the canvas centre.
      const cx = w / 2;
      const cy = h / 2;
      const dx = p.x - cx;
      const dy = p.y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;

      // Radial push from bass — gentle outward drift
      const bassForce = audio.bass * 0.4 * speedFactor;
      p.vx += (dx / dist) * bassForce * dt * p.radius;
      p.vy += (dy / dist) * bassForce * dt * p.radius;

      // Swirl from mid frequencies — slow orbital motion
      const swirlForce = audio.mid * 0.25 * speedFactor;
      p.vx += (-dy / dist) * swirlForce * dt * 0.4;
      p.vy += (dx / dist) * swirlForce * dt * 0.4;

      // Micro-jitter from high frequencies — barely perceptible
      const jitterForce = audio.high * 0.15 * speedFactor;
      p.vx += (Math.random() - 0.5) * jitterForce * dt * 1.5;
      p.vy += (Math.random() - 0.5) * jitterForce * dt * 1.5;

      // ── 2. Natural drift (always on, gives idle life — slow, ambient) ──
      const driftAngle = p.pulsePhase + time * 0.00015;
      p.vx += Math.cos(driftAngle) * 0.01 * dt;
      p.vy += Math.sin(driftAngle) * 0.01 * dt;

      // ── 3. Friction ──
      p.vx *= FRICTION;
      p.vy *= FRICTION;

      // Clamp speed
      const currentSpeed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
      const maxAllowedSpeed = MAX_SPEED * speedFactor;
      if (currentSpeed > maxAllowedSpeed) {
        p.vx = (p.vx / currentSpeed) * maxAllowedSpeed;
        p.vy = (p.vy / currentSpeed) * maxAllowedSpeed;
      }

      // ── 4. Integrate position ──
      p.x += p.vx * dt * 60; // scale to ~60fps
      p.y += p.vy * dt * 60;

      // ── 5. Wall collisions with bounce ──
      if (p.x - p.radius < 0) {
        p.x = p.radius;
        p.vx = Math.abs(p.vx) * BOUNCE;
      }
      if (p.x + p.radius > w) {
        p.x = w - p.radius;
        p.vx = -Math.abs(p.vx) * BOUNCE;
      }
      if (p.y - p.radius < 0) {
        p.y = p.radius;
        p.vy = Math.abs(p.vy) * BOUNCE;
      }
      if (p.y + p.radius > h) {
        p.y = h - p.radius;
        p.vy = -Math.abs(p.vy) * BOUNCE;
      }

      // ── 6. Pulse opacity ──
      const pulseFactor = 0.5 + 0.5 * Math.sin(p.pulsePhase + time * 0.001 * p.pulseSpeed);
      const audioOpacityBoost = intensity * 0.04;
      const drawOpacity = p.opacity * pulseFactor + audioOpacityBoost;

      // ── 7. Draw ──
      const gradient = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.radius * 2.5);
      gradient.addColorStop(0, `hsla(${p.hue}, ${p.saturation}%, ${p.lightness}%, ${drawOpacity})`);
      gradient.addColorStop(0.5, `hsla(${p.hue}, ${p.saturation}%, ${p.lightness * 0.8}%, ${drawOpacity * 0.5})`);
      gradient.addColorStop(1, `hsla(${p.hue}, ${p.saturation}%, ${p.lightness}%, 0)`);

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 2.5, 0, Math.PI * 2);
      ctx.fillStyle = gradient;
      ctx.fill();

      // Small solid core
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 0.5, 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${p.hue}, ${p.saturation}%, ${p.lightness + 10}%, ${drawOpacity * 1.5})`;
      ctx.fill();
    }

    animFrameRef.current = requestAnimationFrame(animate);
  }, [getAudioEnergy]);

  // Setup and resize handler
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const resize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      if (!rect) return;
      const w = rect.width;
      const h = rect.height;

      // Handle high-DPI
      const dpr = window.devicePixelRatio || 1;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;

      const ctx = canvas.getContext("2d");
      if (ctx) ctx.scale(dpr, dpr);

      dimensionsRef.current = { w, h };
      initParticles(w, h);
    };

    resize();
    const observer = new ResizeObserver(resize);
    if (canvas.parentElement) observer.observe(canvas.parentElement);

    animFrameRef.current = requestAnimationFrame(animate);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(animFrameRef.current);
    };
  }, [initParticles, animate]);

  // Reinitialise analyser data when analyser changes
  useEffect(() => {
    if (analyser) {
      analyserDataRef.current = new Uint8Array(analyser.frequencyBinCount);
    } else {
      analyserDataRef.current = null;
    }
  }, [analyser]);

  return (
    <canvas
      ref={canvasRef}
      className={cn("absolute inset-0 pointer-events-none z-0", className)}
      style={{ touchAction: "none" }}
    />
  );
}
