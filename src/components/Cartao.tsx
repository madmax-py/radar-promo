"use client";
import type { CSSProperties } from "react";
import { Ic } from "./Icones";
import { CompatTag, CupomBtn, LinkCanal, ParcTxt, Specs, useConfirmacao } from "./Pecas";
import { brl, FORMA, lk, nomeCanal, quando, type Oferta } from "./util";

interface Props {
  o: Oferta;
  novo: boolean;
  comCategoria?: boolean;
  onAbrir: (o: Oferta) => void; // abre o modal do produto
  onAddPc: (o: Oferta) => void;
  ordem?: number; // posição na lista, para o atraso da entrada em cascata
}

export function Cartao({ o, novo, comCategoria, onAbrir, onAddPc, ordem = 0 }: Props) {
  const [adicionado, confirmar] = useConfirmacao();
  const menor = (o.vezes ?? 0) > 1 && o.preco <= (o.menor_historico ?? Infinity);
  const temExtra = !!o.compat || !!o.cupom;
  return (
    <article className={`card${novo ? " e-novo" : ""}${o.compat === "erro" ? " c-erro" : ""}`}
      style={{ "--i": Math.min(ordem, 12) } as CSSProperties}>
      <button type="button" className={`img${o.imagem ? "" : " vazio"}`} aria-label={`Ver detalhes: ${o.titulo}`}
        style={o.imagem ? { backgroundImage: `url("${o.imagem}")` } : undefined} onClick={() => onAbrir(o)}>
        {!o.imagem && <Ic n="caixa" />}
        {(novo || menor) && (
          <div className="selos">
            {novo && <span className="selo novo">Novo</span>}
            {menor && <span className="selo min"><Ic n="desce" />Menor preço</span>}
          </div>
        )}
      </button>
      <div className="c">
        {comCategoria && <span className="cat-tag">{o.categoria}</span>}
        <h3 className="titulo" title={o.titulo}><button type="button" className="titulo-btn" onClick={() => onAbrir(o)}>{o.titulo}</button></h3>
        <div className="preco-bloco">
          <div className="preco">
            {brl(o.preco)}
            {o.forma_pagamento && <small>{FORMA[o.forma_pagamento]}</small>}
            {o.preco_antigo ? <s>{brl(o.preco_antigo)}</s> : null}
          </div>
          {o.preco_parcelado != null && o.preco_parcelado !== o.preco && <div className="parc">ou <ParcTxt o={o} /></div>}
        </div>
        {temExtra && <div className="linha-extra"><CompatTag n={o.compat} />{o.cupom && <CupomBtn cupom={o.cupom} />}</div>}
        <Specs specs={o.specs} />
        <div className="meta">
          {o.loja && <><b>{o.loja}</b> · </>}{nomeCanal(o.canal)} · {quando(o.data)}<LinkCanal o={o} />
        </div>
      </div>
      <div className="acoes">
        {o.link && <a className="btn pri" href={lk(o)} target="_blank" rel="noopener noreferrer">Ver oferta</a>}
        <button className="btn" title="Histórico de preço e detalhes" onClick={() => onAbrir(o)}>
          <Ic n="hist" />{(o.vezes ?? 0) > 1 && <span className="n">{o.vezes}×</span>}
        </button>
        <button className="btn" title="Adicionar ao Meu PC" onClick={() => { onAddPc(o); confirmar(); }}>
          <span className="t-icon-swap" data-state={adicionado ? "b" : "a"}>
            <span className="t-icon" data-icon="a"><Ic n="mais" /></span>
            <span className="t-icon" data-icon="b"><Ic n="ok" /></span>
          </span>
          <span className="t">PC</span>
        </button>
      </div>
    </article>
  );
}
