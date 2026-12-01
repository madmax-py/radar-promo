/** Peças visuais do painel de admin (/admin), no padrão de dashboard do shadcn. */
import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Table } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { Ic } from "./Icones";

export function Secao({ titulo, extra, children }: { titulo: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-10">
      <h2 className="mb-4 flex flex-wrap items-baseline gap-x-2 font-heading text-lg font-semibold">
        {titulo}{extra && <small className="text-sm font-normal text-muted-foreground">{extra}</small>}
      </h2>
      {children}
    </section>
  );
}

export function Cards({ children }: { children: ReactNode }) {
  return <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{children}</div>;
}

/** Cartão de número: rótulo em cima, valor grande e as explicações abaixo. */
export function CardNum({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader><CardDescription>{titulo}</CardDescription></CardHeader>
      <CardContent className="flex flex-col gap-2">{children}</CardContent>
    </Card>
  );
}

export function Num({ children, ruim }: { children: ReactNode; ruim?: boolean }) {
  return (
    <p className={cn("text-2xl font-semibold tabular-nums [&_small]:text-sm [&_small]:font-normal [&_small]:text-muted-foreground", ruim && "text-destructive")}>
      {children}
    </p>
  );
}

export function Sub({ children, atencao, className }: { children: ReactNode; atencao?: boolean; className?: string }) {
  return (
    <p className={cn("text-sm text-muted-foreground [&_svg]:inline [&_svg]:align-text-bottom", atencao && "text-warning", className)}>
      {children}
    </p>
  );
}

export function Atencao({ children }: { children: ReactNode }) {
  return <Sub atencao><Ic n="aviso" /> {children}</Sub>;
}

const COR_BARRA = {
  ok: "[&_[data-slot=progress-indicator]]:bg-success",
  aviso: "[&_[data-slot=progress-indicator]]:bg-warning",
  erro: "[&_[data-slot=progress-indicator]]:bg-destructive",
  grafico: "[&_[data-slot=progress-indicator]]:bg-chart-2",
} as const;

/** Barra de uso: verde, amarela a partir de 70% e vermelha a partir de 90% (ou a cor dos gráficos). */
export function Barra({ frac, cor }: { frac: number; cor?: keyof typeof COR_BARRA }) {
  const p = Math.min(1, Math.max(0, frac));
  const nivel = cor ?? (p >= 0.9 ? "erro" : p >= 0.7 ? "aviso" : "ok");
  return <Progress value={Math.max(p * 100, 1)} aria-label="Uso" className={cn("flex-1", COR_BARRA[nivel])} />;
}

/** Tabela com borda e cabeçalho em destaque, como nos dashboards do shadcn. */
export function CaixaTabela({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-lg border", className)}>
      <Table className="[&_[data-slot=table-header]]:bg-muted">{children}</Table>
    </div>
  );
}

const ESTADO = {
  ok: "text-success", erro: "text-destructive", fila: "text-warning", rodando: "text-chart-3 before:t-pulso", neutro: "text-muted-foreground",
} as const;
export type Estado = keyof typeof ESTADO;

/** "● Ok", "● Rodando"… */
export function Estado({ e, children }: { e: Estado; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-xs font-medium whitespace-nowrap before:size-2 before:rounded-full before:bg-current", ESTADO[e])}>
      {children}
    </span>
  );
}
