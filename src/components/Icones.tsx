/** Ícones do site (lucide, o conjunto do shadcn). <Ic n="..."/> escolhe um pelo nome. */
import {
  ArrowLeft, ArrowLeftRight, ArrowRight, Bell, ChartLine, Check, CircleX, ExternalLink, Funnel, Info, LogIn, LogOut, Monitor,
  Package, Pencil, Plus, Radar, RadioTower, RefreshCw, Search, Shield, SlidersHorizontal, Tag, Trash, TrendingDown,
  TriangleExclamationPoint, X, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ICONES = {
  radar: Radar, busca: Search, montar: SlidersHorizontal, sino: Bell, pc: Monitor, cupom: Tag, hist: ChartLine, mais: Plus,
  trocar: ArrowLeftRight, x: X, ok: Check, aviso: TriangleExclamationPoint, erro: CircleX, info: Info, desce: TrendingDown,
  dir: ArrowRight, esq: ArrowLeft, caixa: Package, antena: RadioTower, sair: LogOut, atualizar: RefreshCw, lixo: Trash,
  lapis: Pencil, externo: ExternalLink, escudo: Shield, filtro: Funnel, entrar: LogIn,
} satisfies Record<string, LucideIcon>;

export type NomeIcone = keyof typeof ICONES;

export function Ic({ n, className }: { n: NomeIcone; className?: string }) {
  const Icone = ICONES[n];
  return <Icone aria-hidden="true" className={cn("size-4 shrink-0", className)} />;
}
