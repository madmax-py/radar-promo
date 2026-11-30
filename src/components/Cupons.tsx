"use client";
/** Aba Cupons: um cartão por código, com o desconto, onde foi postado e alguns produtos que usam o cupom. */
import type { CSSProperties } from "react";
import type { Cupom } from "@/lib/cupons";
import { CupomBtn, Miniatura } from "./Pecas";
import { brl, FORMA, lk, quando, type Oferta } from "./util";

export type CupomTela = Omit<Cupom, "ultima" | "exemplos"> & { ultima: string; exemplos: Oferta[] };

export function CuponsLista({ cupons, onAbrir }: { cupons: CupomTela[]; onAbrir: (o: Oferta) => void }) {
  return (
    <div className="grade-cupons">
      {cupons.map((c, i) => (
        <article key={c.cupom} className={`cupom-card${c.encerrado ? " encerrado" : ""}`} style={{ "--i": Math.min(i, 12) } as CSSProperties}>
          <div className="cc-topo">
            <CupomBtn cupom={c.cupom} dica="Copiar cupom" />
            {c.encerrado && <span className="tag c-erro" title="O canal avisou que o cupom acabou">Encerrado</span>}
            {c.loja && <span className="cc-loja">{c.loja}</span>}
          </div>
          {c.descricao && <p className="cc-desc">{c.descricao}</p>}
          <div className="cc-meta">
            {c.n} oferta{c.n > 1 ? "s" : ""} · {quando(c.ultima)} · @{c.canais[0]}
            {c.canais.length > 1 && <span title={c.canais.map((x) => "@" + x).join(", ")}> +{c.canais.length - 1}</span>}
            {c.post?.link && <> · <a href={lk(c.post)} target="_blank" rel="noopener noreferrer">resgatar</a></>}
          </div>
          {c.exemplos.length > 0 && (
            <ul className="cc-ex">
              {c.exemplos.map((o) => (
                <li key={`${o.canal}/${o.msg_id}`}>
                  <button type="button" onClick={() => onAbrir(o)} title={o.titulo}>
                    <Miniatura imagem={o.imagem} />
                    <span className="cc-tit">{o.titulo}</span>
                    <span className="cc-preco">{brl(o.preco)}{o.forma_pagamento && <small> {FORMA[o.forma_pagamento]}</small>}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </article>
      ))}
    </div>
  );
}
