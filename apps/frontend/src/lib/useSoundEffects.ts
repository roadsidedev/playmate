"use client";

import { useCallback } from "react";

// Simple sound effects using Web Audio API
export function useSoundEffects() {
  const playMoveSound = useCallback(() => {
    try {
      const audioContext = new (window.AudioContext ||
        (window as any).webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);

      oscillator.frequency.value = 440; // A4 note
      oscillator.type = "sine";

      gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(
        0.01,
        audioContext.currentTime + 0.1,
      );

      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + 0.1);
    } catch (error) {
      console.error("Error playing move sound:", error);
    }
  }, []);

  const playCaptureSound = useCallback(() => {
    try {
      const audioContext = new (window.AudioContext ||
        (window as any).webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);

      oscillator.frequency.value = 220; // A3 note
      oscillator.type = "square";

      gainNode.gain.setValueAtTime(0.4, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(
        0.01,
        audioContext.currentTime + 0.15,
      );

      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + 0.15);
    } catch (error) {
      console.error("Error playing capture sound:", error);
    }
  }, []);

  const playKingSound = useCallback(() => {
    try {
      const audioContext = new (window.AudioContext ||
        (window as any).webkitAudioContext)();

      // Create a series of notes for a triumphant sound
      const notes = [523, 659, 784]; // C5, E5, G5

      notes.forEach((freq, index) => {
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();

        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);

        oscillator.frequency.value = freq;
        oscillator.type = "triangle";

        const startTime = audioContext.currentTime + index * 0.1;
        gainNode.gain.setValueAtTime(0.3, startTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, startTime + 0.2);

        oscillator.start(startTime);
        oscillator.stop(startTime + 0.2);
      });
    } catch (error) {
      console.error("Error playing king sound:", error);
    }
  }, []);

  const playClickSound = useCallback(() => {
    try {
      const audioContext = new (window.AudioContext ||
        (window as any).webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);

      oscillator.frequency.value = 800;
      oscillator.type = "sine";

      gainNode.gain.setValueAtTime(0.2, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(
        0.01,
        audioContext.currentTime + 0.05,
      );

      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + 0.05);
    } catch (error) {
      console.error("Error playing click sound:", error);
    }
  }, []);

  return {
    playMoveSound,
    playCaptureSound,
    playKingSound,
    playClickSound,
  };
}

// Haptic feedback utility
export function useHapticFeedback() {
  const vibrateLight = useCallback(() => {
    if ("vibrate" in navigator) {
      navigator.vibrate(50);
    }
  }, []);

  const vibrateMedium = useCallback(() => {
    if ("vibrate" in navigator) {
      navigator.vibrate(100);
    }
  }, []);

  const vibrateHeavy = useCallback(() => {
    if ("vibrate" in navigator) {
      navigator.vibrate([30, 10, 30]);
    }
  }, []);

  const vibrateError = useCallback(() => {
    if ("vibrate" in navigator) {
      navigator.vibrate([50, 50, 50]);
    }
  }, []);

  return {
    vibrateLight,
    vibrateMedium,
    vibrateHeavy,
    vibrateError,
  };
}
