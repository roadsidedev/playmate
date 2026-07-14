"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "music_enabled";
const VOLUME = 0.2; // Between 0.15-0.25 as specified
const FADE_IN_DURATION = 1.5; // 1.5 seconds fade-in

// ── Audio Analyser Context ───────────────────────────────────────────────
// Exposes raw frequency data so wallpaper / particle systems can react to
// the music in real time.  Only active when the user has enabled music.
interface AudioAnalyserContextType {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
}

const AudioAnalyserContext = createContext<AudioAnalyserContextType>({
  analyser: null,
  isPlaying: false,
});

export function useAudioAnalyser() {
  return useContext(AudioAnalyserContext);
}

// ── Music Controls Context (original) ───────────────────────────────────
interface MusicContextType {
  isPlaying: boolean;
  toggleMusic: () => void;
}

const MusicContext = createContext<MusicContextType | undefined>(undefined);

export function useMusicControls() {
  const context = useContext(MusicContext);
  if (!context) {
    return { isPlaying: false, toggleMusic: () => {} };
  }
  return context;
}

// ── Standalone toggle button ─────────────────────────────────────────────
export function MusicToggleButton({ className, id }: { className?: string; id?: string }) {
  const { isPlaying, toggleMusic } = useMusicControls();

  return (
    <Button
      id={id}
      variant="glass"
      size="icon"
      onClick={toggleMusic}
      title={isPlaying ? "Mute music" : "Unmute music"}
      className={cn("h-8 w-8 rounded-full", className)}
    >
      {isPlaying ? (
        <Volume2 className="h-4 w-4" />
      ) : (
        <VolumeX className="h-4 w-4 text-[color:var(--text-muted)]" />
      )}
    </Button>
  );
}

// ── Provider ─────────────────────────────────────────────────────────────
export function BackgroundMusic({ children }: { children?: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const fadeIntervalRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Initialise Web Audio API analyser when the audio element mounts
  useEffect(() => {
    if (!isMounted || !audioRef.current) return;

    // Web Audio API requires a user gesture — we create the context lazily
    // the first time the user hits play.
    const setupAnalyser = () => {
      if (!audioRef.current) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioContext();
      }
      const ctx = audioCtxRef.current;

      if (ctx.state === "suspended") {
        ctx.resume();
      }

      if (!sourceRef.current) {
        sourceRef.current = ctx.createMediaElementSource(audioRef.current);
      }

      if (!analyserRef.current) {
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256; // 128 frequency bins — good balance of detail / perf
        analyser.smoothingTimeConstant = 0.8;
        sourceRef.current.connect(analyser);
        analyser.connect(ctx.destination);
        analyserRef.current = analyser;
      }
    };

    // We hook into the play event — the first time the user enables music,
    // the context wakes up and the analyser wires in.
    const audio = audioRef.current;
    audio.addEventListener("playing", setupAnalyser, { once: true });

    return () => {
      audio.removeEventListener("playing", setupAnalyser);
    };
  }, [isMounted]);

  // Load persisted preference from localStorage
  useEffect(() => {
    if (!isMounted) return;
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "false") {
      setIsPlaying(false);
    }
  }, [isMounted]);

  // Handle audio playback with fade-in effect
  useEffect(() => {
    if (!isMounted || !audioRef.current) return;

    const audio = audioRef.current;

    if (isPlaying) {
      audio.volume = 0;
      const playPromise = audio.play();

      if (playPromise !== undefined) {
        playPromise
          .then(() => fadeIn(audio))
          .catch((error) => {
            console.log("Audio play blocked, user will enable manually:", error);
          });
      }

      // Resume audio context if it was suspended
      if (audioCtxRef.current?.state === "suspended") {
        audioCtxRef.current.resume();
      }
    } else {
      if (fadeIntervalRef.current) {
        clearInterval(fadeIntervalRef.current);
        fadeIntervalRef.current = null;
      }
      audio.pause();
    }

    localStorage.setItem(STORAGE_KEY, isPlaying.toString());

    return () => {
      if (fadeIntervalRef.current) {
        clearInterval(fadeIntervalRef.current);
      }
    };
  }, [isPlaying, isMounted]);

  const fadeIn = (audio: HTMLAudioElement) => {
    if (fadeIntervalRef.current) {
      clearInterval(fadeIntervalRef.current);
    }

    const steps = 30;
    const stepDuration = (FADE_IN_DURATION * 1000) / steps;
    const volumeIncrement = VOLUME / steps;
    let currentStep = 0;

    fadeIntervalRef.current = setInterval(() => {
      currentStep++;
      const newVolume = Math.min(volumeIncrement * currentStep, VOLUME);
      audio.volume = newVolume;

      if (currentStep >= steps) {
        if (fadeIntervalRef.current) {
          clearInterval(fadeIntervalRef.current);
          fadeIntervalRef.current = null;
        }
      }
    }, stepDuration);
  };

  const toggleMusic = () => {
    setIsPlaying((prev) => !prev);
  };

  if (!isMounted) {
    return (
      <MusicContext.Provider value={{ isPlaying: false, toggleMusic: () => {} }}>
        <AudioAnalyserContext.Provider value={{ analyser: null, isPlaying: false }}>
          {children}
        </AudioAnalyserContext.Provider>
      </MusicContext.Provider>
    );
  }

  return (
    <MusicContext.Provider value={{ isPlaying, toggleMusic }}>
      <AudioAnalyserContext.Provider value={{
        analyser: analyserRef.current,
        isPlaying,
      }}>
        <audio ref={audioRef} src="/audio/idea10.mp3" loop preload="metadata" />
        {children}
      </AudioAnalyserContext.Provider>
    </MusicContext.Provider>
  );
}
