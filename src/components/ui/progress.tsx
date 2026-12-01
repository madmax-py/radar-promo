import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Barra de progresso (0 a 100). */
export function Progress({ className, value, children, ...props }: ComponentProps<"div"> & { value?: number | null }) {
  const v = Math.min(100, Math.max(0, value ?? 0));
  return (
    <div data-slot="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)}
      className={cn("flex flex-wrap gap-3", className)} {...props}>
      {children}
      <div data-slot="progress-track" className="relative flex h-1 w-full items-center overflow-x-hidden rounded-full bg-muted">
        <div data-slot="progress-indicator" className="h-full bg-primary transition-all" style={{ width: `${v}%` }} />
      </div>
    </div>
  );
}
