import type { ComponentProps } from "react";
import { Ic } from "@/components/Icones";
import { cn } from "@/lib/utils";

type Props = Omit<ComponentProps<"input">, "type" | "onChange"> & { onCheckedChange?: (marcado: boolean) => void };

/** Caixa de marcar: um <input type="checkbox"> nativo com a cara do shadcn (o ✓ aparece por CSS). */
export function Checkbox({ className, onCheckedChange, ...props }: Props) {
  return (
    <span className={cn("relative inline-grid size-4 shrink-0 place-items-center", className)}>
      <input type="checkbox" data-slot="checkbox" onChange={(e) => onCheckedChange?.(e.target.checked)}
        className="peer m-0 size-4 cursor-pointer appearance-none rounded-[4px] border border-input transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 checked:border-primary checked:bg-primary dark:bg-input/30 dark:checked:bg-primary"
        {...props} />
      {/* área de toque maior, como no shadcn */}
      <span aria-hidden="true" className="pointer-events-none absolute -inset-x-3 -inset-y-2" />
      <Ic n="ok" data-slot="checkbox-indicator"
        className="pointer-events-none absolute hidden size-3.5 text-primary-foreground peer-checked:block" />
    </span>
  );
}
