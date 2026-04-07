import { cn } from "@/lib/utils";

export function NeoSkeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "animate-pulse bg-neo-black/10 dark:bg-white/10",
        className
      )}
    />
  );
}
