"use client";
import { createContext, useContext, type ComponentProps, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

/** Abas acessíveis (role="tab", setas do teclado), no lugar do Tabs do Base UI. Só o estilo "line" é usado. */
const Ctx = createContext<{ value: string; onValueChange: (v: string) => void }>({ value: "", onValueChange: () => {} });

export function Tabs({ value, onValueChange, className, ...props }:
  Omit<ComponentProps<"div">, "onChange"> & { value: string; onValueChange: (v: string) => void }) {
  return (
    <Ctx.Provider value={{ value, onValueChange }}>
      <div data-slot="tabs" data-orientation="horizontal" className={cn("group/tabs flex flex-col gap-2", className)} {...props} />
    </Ctx.Provider>
  );
}

/** ← → Home End andam entre as abas e já ativam a escolhida. */
function teclas(e: KeyboardEvent<HTMLDivElement>) {
  const abas = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)')];
  const i = abas.indexOf(document.activeElement as HTMLButtonElement);
  if (i < 0) return;
  const destino = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: abas.length - 1 }[e.key];
  if (destino === undefined) return;
  e.preventDefault();
  const aba = abas[(destino + abas.length) % abas.length];
  aba.focus();
  aba.click();
}

export function TabsList({ className, variant = "default", ...props }: ComponentProps<"div"> & { variant?: "default" | "line" }) {
  return (
    <div role="tablist" data-slot="tabs-list" data-variant={variant} onKeyDown={teclas}
      className={cn(
        "group/tabs-list inline-flex h-8 w-fit items-center justify-center rounded-lg p-[3px] text-muted-foreground data-[variant=line]:rounded-none",
        variant === "line" ? "gap-1 bg-transparent" : "bg-muted", className,
      )}
      {...props} />
  );
}

export function TabsTrigger({ className, value, ...props }: Omit<ComponentProps<"button">, "value"> & { value: string }) {
  const ctx = useContext(Ctx);
  const ativa = ctx.value === value;
  return (
    <button type="button" role="tab" aria-selected={ativa} tabIndex={ativa ? 0 : -1} data-slot="tabs-trigger"
      data-active={ativa ? "" : undefined} onClick={() => ctx.onValueChange(value)}
      className={cn(
        "relative inline-flex h-[calc(100%-1px)] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-transparent px-1.5 py-0.5 text-sm font-medium whitespace-nowrap text-foreground/60 transition-all hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 dark:text-muted-foreground dark:hover:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        "group-data-[variant=default]/tabs-list:data-active:shadow-sm group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-active:bg-transparent dark:group-data-[variant=line]/tabs-list:data-active:border-transparent dark:group-data-[variant=line]/tabs-list:data-active:bg-transparent",
        "data-active:bg-background data-active:text-foreground dark:data-active:border-input dark:data-active:bg-input/30 dark:data-active:text-foreground",
        "after:absolute after:inset-x-0 after:bottom-[-5px] after:h-0.5 after:bg-foreground after:opacity-0 after:transition-opacity group-data-[variant=line]/tabs-list:data-active:after:opacity-100",
        className,
      )}
      {...props} />
  );
}
