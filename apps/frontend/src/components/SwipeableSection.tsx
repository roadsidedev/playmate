"use client";

import { useCallback, useEffect, useState } from "react";
import useEmblaCarousel from "embla-carousel-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface SwipeableSectionProps {
  sections: React.ReactNode[];
  sectionLabels: string[];
  className?: string;
}

export function SwipeableSection({
  sections,
  sectionLabels,
  className = "",
}: SwipeableSectionProps) {
  const [emblaRef, emblaApi] = useEmblaCarousel({
    loop: false,
    align: "start",
    skipSnaps: false,
    dragFree: false,
  });

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);

  const scrollTo = useCallback(
    (index: number) => emblaApi && emblaApi.scrollTo(index),
    [emblaApi]
  );

  const onSelect = useCallback(() => {
    if (!emblaApi) return;
    setSelectedIndex(emblaApi.selectedScrollSnap());
    setCanScrollPrev(emblaApi.canScrollPrev());
    setCanScrollNext(emblaApi.canScrollNext());
  }, [emblaApi]);

  useEffect(() => {
    if (!emblaApi) return;

    onSelect();
    emblaApi.on("select", onSelect);
    emblaApi.on("reInit", onSelect);

    return () => {
      emblaApi.off("select", onSelect);
      emblaApi.off("reInit", onSelect);
    };
  }, [emblaApi, onSelect]);

  // Keyboard navigation
  useEffect(() => {
    if (!emblaApi) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft" && canScrollPrev) {
        emblaApi.scrollPrev();
      } else if (event.key === "ArrowRight" && canScrollNext) {
        emblaApi.scrollNext();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [emblaApi, canScrollPrev, canScrollNext]);

  return (
    <div className={`w-full h-full flex flex-col ${className}`}>
      {/* Tab Navigation */}
      <div className="mb-3 flex flex-shrink-0 gap-2 sm:mb-4">
        {sectionLabels.map((label, index) => (
          <Button
            key={index}
            type="button"
            variant={index === selectedIndex ? "glass" : "ghost"}
            className={cn(
              "flex-1 py-2.5 text-sm font-semibold transition-all sm:text-base",
              index === selectedIndex
                ? "bg-white/20 text-white shadow-lg"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            )}
            aria-label={`Go to ${label}`}
            aria-current={index === selectedIndex ? "true" : "false"}
            onClick={() => scrollTo(index)}
          >
            {label}
          </Button>
        ))}
      </div>

      {/* Swipeable Container */}
      <div className="overflow-hidden flex-1" ref={emblaRef}>
        <div className="flex touch-pan-y h-full">
          {sections.map((section, index) => (
            <div
              key={index}
              className="flex-[0_0_100%] min-w-0 h-full"
              role="tabpanel"
              aria-labelledby={`tab-${index}`}
              aria-hidden={index !== selectedIndex}
            >
              {section}
            </div>
          ))}
        </div>
      </div>

      {/* Dot Indicators */}
      <div
        className="flex justify-center gap-2 mt-3 sm:mt-4 flex-shrink-0"
        role="tablist"
        aria-label="Section navigation"
      >
        {sections.map((_, index) => (
          <Button
            key={index}
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => scrollTo(index)}
            className={cn(
              "h-2 rounded-full p-0 transition-all hover:bg-white/40",
              index === selectedIndex ? "w-8 bg-white" : "w-2 bg-white/30"
            )}
            aria-label={`Go to ${sectionLabels[index]}`}
            aria-selected={index === selectedIndex}
            role="tab"
          >
            <span className="sr-only">Go to {sectionLabels[index]}</span>
          </Button>
        ))}
      </div>
    </div>
  );
}
