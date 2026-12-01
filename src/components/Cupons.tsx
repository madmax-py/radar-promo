"use client";
/** Aba Cupons: um cartão por código, com o desconto, onde foi postado e alguns produtos que usam o cupom. */
import type { CSSProperties } from "react";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { Cupom } from "@/lib/cupons";
import { cn } from "@/lib/utils";
import { CupomBtn, Miniatura, Selo, useEntrada } from "./Pecas";
import { brl, FORMA, lk, quando, type Oferta } from "./util";

export type CupomTela = Omit<Cupom, "ultima" | "exemplos"> & { ultima: string; exemplos: Oferta[] };

export function CuponsLista({ cupons, onAbrir }: { cupons: CupomTela[]; onAbrir: (o: Oferta) => void }) {
  const animar = useEntrada();
  return (
    <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {cupons.map((c, i) => (
        <Card key={c.cupom} size="sm" className={cn("t-erguer", animar && "t-entrar", c.encerrado && "opacity-60")} style={{ "--i": Math.min(i, 12) } as CSSProperties}>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              <CupomBtn cupom={c.cupom} dica="Copiar cupom" grande />
              {c.encerrado && <Selo tom="erro" title="O canal avisou que o cupom acabou">Encerrado</Selo>}
            </CardTitle>
            {c.loja && <CardAction className="text-sm font-medium">{c.loja}</CardAction>}
            <CardDescription className="text-xs">
              {c.n} oferta{c.n > 1 ? "s" : ""} · {quando(c.ultima)} · @{c.canais[0]}
              {c.canais.length > 1 && <span title={c.canais.map((x) => "@" + x).join(", ")}> +{c.canais.length - 1}</span>}
              {c.post?.link && <> · <a href={lk(c.post)} target="_blank" rel="noopener noreferrer">resgatar</a></>}
            </CardDescription>
          </CardHeader>
          {(c.descricao || c.exemplos.length > 0) && (
            <CardContent className="flex flex-col gap-2">
              {c.descricao && <p className="text-sm font-medium">{c.descricao}</p>}
              {c.exemplos.length > 0 && (
                <ul className="flex flex-col gap-1 border-t pt-2">
                  {c.exemplos.map((o) => (
                    <li key={`${o.canal}/${o.msg_id}`}>
                      <button type="button" onClick={() => onAbrir(o)} title={o.titulo}
                        className="grid w-full cursor-pointer grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-2 rounded-md p-1 text-left hover:bg-muted">
                        <Miniatura imagem={o.imagem} className="size-10 rounded-md" />
                        <span className="truncate text-sm">{o.titulo}</span>
                        <span className="text-sm font-semibold whitespace-nowrap tabular-nums">
                          {brl(o.preco)}{o.forma_pagamento && <small className="text-xs font-normal text-muted-foreground"> {FORMA[o.forma_pagamento]}</small>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          )}
        </Card>
      ))}
    </div>
  );
}
