"use client";
import type { CSSProperties } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Ic } from "./Icones";
import { CompatTag, CupomBtn, LinkCanal, ParcTxt, Specs, useConfirmacao, useEntrada } from "./Pecas";
import { brl, FORMA, lk, nomeCanal, quando, type Oferta } from "./util";

interface Props {
  o: Oferta;
  novo: boolean;
  comCategoria?: boolean;
  onAbrir: (o: Oferta) => void; // abre o modal do produto
  onAddPc: (o: Oferta) => void;
  ordem?: number; // posição na lista, para o atraso da entrada em cascata
}

/** Preço em destaque, forma de pagamento e o preço "de" riscado. */
export function Preco({ o, className }: { o: Oferta; className?: string }) {
  return (
    <div className={cn("text-xl font-semibold tabular-nums", className)}>
      {brl(o.preco)}
      {o.forma_pagamento && <small className="ml-1.5 text-xs font-normal text-muted-foreground">{FORMA[o.forma_pagamento]}</small>}
      {o.preco_antigo ? <s className="ml-1.5 text-xs font-normal text-muted-foreground">{brl(o.preco_antigo)}</s> : null}
    </div>
  );
}

export function SeloMenor({ animar = true }: { animar?: boolean }) {
  return <Badge className={cn(animar && "t-pop", "bg-success text-white dark:text-background")}><Ic n="desce" />Menor preço</Badge>;
}

export function Cartao({ o, novo, comCategoria, onAbrir, onAddPc, ordem = 0 }: Props) {
  const [adicionado, confirmar] = useConfirmacao();
  const animar = useEntrada();
  const menor = (o.vezes ?? 0) > 1 && o.preco <= (o.menor_historico ?? Infinity);
  const temExtra = !!o.compat || !!o.cupom;
  return (
    <Card size="sm" className={cn("snap-start t-erguer", animar && "t-entrar", novo && "ring-primary/50", o.compat === "erro" && "opacity-60")}
      style={{ "--i": Math.min(ordem, 12) } as CSSProperties}>
      {/* celular: foto à esquerda; telas maiores: foto em cima */}
      <CardContent className="grid flex-1 grid-cols-[6rem_minmax(0,1fr)] items-start gap-3 md:flex md:flex-col">
        <button type="button" aria-label={`Ver detalhes: ${o.titulo}`} onClick={() => onAbrir(o)}
          className={cn("relative aspect-square w-full cursor-zoom-in rounded-lg bg-white bg-contain bg-center bg-no-repeat outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:aspect-video",
            !o.imagem && "grid place-items-center bg-muted text-muted-foreground")}
          style={o.imagem ? { backgroundImage: `url("${o.imagem}")` } : undefined}>
          {!o.imagem && <Ic n="caixa" className="size-6" />}
          {(novo || menor) && (
            <div className="absolute top-1 left-1 flex flex-wrap gap-1">
              {novo && <Badge className={cn(animar && "t-pop")}>Novo</Badge>}
              {menor && <SeloMenor animar={animar} />}
            </div>
          )}
        </button>
        <div className="flex h-full min-w-0 flex-col gap-2">
          {comCategoria && <span className="text-xs text-muted-foreground">{o.categoria}</span>}
          <h3 className="line-clamp-2 min-h-10 text-sm font-medium" title={o.titulo}>
            <button type="button" className="cursor-pointer text-left hover:underline" onClick={() => onAbrir(o)}>{o.titulo}</button>
          </h3>
          <div className="flex flex-col gap-1">
            <Preco o={o} />
            {o.preco_parcelado != null && o.preco_parcelado !== o.preco && (
              <div className="text-xs text-muted-foreground tabular-nums">ou <ParcTxt o={o} /></div>
            )}
          </div>
          {temExtra && <div className="flex flex-wrap items-center gap-1"><CompatTag n={o.compat} />{o.cupom && <CupomBtn cupom={o.cupom} />}</div>}
          <Specs specs={o.specs} />
          <div className="mt-auto text-xs text-muted-foreground">
            {o.loja && <><b className="font-medium text-foreground">{o.loja}</b> · </>}{nomeCanal(o.canal)} · {quando(o.data)}<LinkCanal o={o} />
          </div>
        </div>
      </CardContent>
      <CardFooter className="gap-2">
        {o.link && (
          <a className={cn(buttonVariants(), "flex-1 no-underline")} href={lk(o)} target="_blank" rel="noopener noreferrer">
            Ver oferta
          </a>
        )}
        <Button variant="outline" title="Histórico de preço e detalhes" onClick={() => onAbrir(o)}>
          <Ic n="hist" />{(o.vezes ?? 0) > 1 && <span className="text-muted-foreground">{o.vezes}×</span>}
        </Button>
        <Button variant="outline" title="Adicionar ao Meu PC" onClick={() => { onAddPc(o); confirmar(); }}>
          <span className="t-icon-swap" data-state={adicionado ? "b" : "a"}>
            <span data-icon="a"><Ic n="mais" /></span>
            <span data-icon="b"><Ic n="ok" /></span>
          </span>
          PC
        </Button>
      </CardFooter>
    </Card>
  );
}
