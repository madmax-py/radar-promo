import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

type Props = Omit<ComponentProps<"input">, "type" | "onChange"> & { onCheckedChange?: (ligado: boolean) => void };

/** Chave liga/desliga: <input type="checkbox" role="switch"> nativo; a bolinha anda por CSS. */
export function Switch({ className, onCheckedChange, ...props }: Props) {
  return (
    <span data-slot="switch" className={cn("relative inline-flex h-[18.4px] w-8 shrink-0 items-center", className)}>
      <input type="checkbox" role="switch" onChange={(e) => onCheckedChange?.(e.target.checked)}
        className="peer absolute inset-0 m-0 cursor-pointer appearance-none rounded-full border border-transparent bg-input transition-all outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 checked:bg-primary dark:bg-input/80 dark:checked:bg-primary"
        {...props} />
      <span aria-hidden="true"
        className="pointer-events-none relative ml-px block size-4 rounded-full bg-background ring-0 transition-transform peer-checked:translate-x-[calc(100%-2px)] peer-disabled:opacity-50 dark:bg-foreground dark:peer-checked:bg-primary-foreground" />
    </span>
  );
}
