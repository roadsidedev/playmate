"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "music_enabled";
const VOLUME = 0.2; // Between 0.15-0.25 as specified
const FADE_IN_DURATION = 1.5; // 1.5 seconds fade-in

// Context for music controls
interface MusicContextType {
  isPlaying: boolean;
  toggleMusic: () => void;
}

const MusicContext = createContext<MusicContextType | undefined>(undefined);

export function useMusicControls() {
  const context = useContext(MusicContext);
  if (!context) {
    // Return default values when not in provider (for SSR safety)
    return { isPlaying: false, toggleMusic: () => {} };
  }
  return context;
}

// Standalone toggle button that can be placed anywhere
export function MusicToggleButton({ className }: { className?: string }) {
  const { isPlaying, toggleMusic } = useMusicControls();

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggleMusic}
      title={isPlaying ? "Mute music" : "Unmute music"}
      className={cn("h-8 w-8", className)}
    >
      {isPlaying ? (
        <Volume2 className="h-4 w-4" />
      ) : (
        <VolumeX className="h-4 w-4 text-[color:var(--text-muted)]" />
      )}
    </Button>
  );
}

export function BackgroundMusic({ children }: { children?: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMounted, setIsMounted] = useState(false);
  const [showEnablePrompt, setShowEnablePrompt] = useState(false);
  const fadeIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Mount check for client-side only rendering
  useEffect(() => {
    setIsMounted(true);
  }, []);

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
      // Start with volume at 0 for fade-in
      audio.volume = 0;

      // Attempt to play
      const playPromise = audio.play();

      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            // Successfully started playing, apply fade-in
            fadeIn(audio);
            setShowEnablePrompt(false);
          })
          .catch((error) => {
            // Auto-play was blocked (common on mobile)
            console.log(
              "Auto-play blocked, waiting for user interaction:",
              error,
            );
            setShowEnablePrompt(true);

            // Set up one-time click listener to enable audio
            const enableAudio = () => {
              audio.play().then(() => {
                fadeIn(audio);
                setShowEnablePrompt(false);
              });
              document.removeEventListener("click", enableAudio);
              document.removeEventListener("touchstart", enableAudio);
            };

            document.addEventListener("click", enableAudio, { once: true });
            document.addEventListener("touchstart", enableAudio, {
              once: true,
            });
          });
      }
    } else {
      // Clear any ongoing fade
      if (fadeIntervalRef.current) {
        clearInterval(fadeIntervalRef.current);
        fadeIntervalRef.current = null;
      }
      audio.pause();
    }

    // Persist preference
    localStorage.setItem(STORAGE_KEY, isPlaying.toString());

    // Cleanup fade interval on unmount
    return () => {
      if (fadeIntervalRef.current) {
        clearInterval(fadeIntervalRef.current);
      }
    };
  }, [isPlaying, isMounted]);

  // Fade-in implementation
  const fadeIn = (audio: HTMLAudioElement) => {
    // Clear any existing fade interval
    if (fadeIntervalRef.current) {
      clearInterval(fadeIntervalRef.current);
    }

    const steps = 30; // Number of volume increments
    const stepDuration = (FADE_IN_DURATION * 1000) / steps; // ms per step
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
    setShowEnablePrompt(false);
  };

  // Don't render until mounted (avoid hydration issues)
  if (!isMounted) {
    return (
      <MusicContext.Provider
        value={{ isPlaying: false, toggleMusic: () => {} }}
      >
        {children}
      </MusicContext.Provider>
    );
  }

  return (
    <MusicContext.Provider value={{ isPlaying, toggleMusic }}>
      {/* Enable Sound Prompt (mobile graceful degradation) */}
      {showEnablePrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-[color:var(--surface-base)] rounded-lg p-6 max-w-sm shadow-xl border border-[color:var(--border-subtle)]">
            <div className="flex flex-col items-center text-center space-y-4">
              <Volume2 className="h-12 w-12 text-[color:var(--text-accent)]" />
              <div className="space-y-2">
                <h3 className="text-lg font-semibold text-[color:var(--text-primary)]">
                  Enable Background Music
                </h3>
                <p className="text-sm text-[color:var(--text-muted)]">
                  Tap anywhere to start ambient music
                </p>
              </div>
              <Button
                onClick={() => {
                  setShowEnablePrompt(false);
                  if (audioRef.current) {
                    audioRef.current.play().then(() => {
                      fadeIn(audioRef.current!);
                    });
                  }
                }}
                variant="default"
                className="w-full"
              >
                Enable Sound
              </Button>
              <Button
                onClick={toggleMusic}
                variant="ghost"
                size="sm"
                className="text-xs text-[color:var(--text-muted)]"
              >
                Keep Muted
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden audio element */}
      <audio ref={audioRef} src="/audio/idea10.mp3" loop preload="auto" />

      {children}
    </MusicContext.Provider>
  );
}
