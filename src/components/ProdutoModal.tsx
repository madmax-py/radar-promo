"use client";
/** Modal do produto: oferta em destaque, post original, onde mais apareceu (histórico) e compatibilidade com o Meu PC. */
import { useEffect, useState, type ReactNode } from "react";
import type { Resultado } from "@/lib/compat";
import { Ic } from "./Icones";
import { CompatTag, CupomBtn, Fechar, LinkCanal, MsgsCompat, ParcTxt, Shimmer, Specs, useConfirmacao } from "./Pecas";
import { api, brl, ehAmazonApi, FORMA, lk, nomeCanal, paraCompat, quando, type ItemPC, type Oferta } from "./util";

interface Detalhe {
  ok: boolean;
  erro?: string;
  oferta: Oferta & { texto: string };
  historico: Oferta[];
  compat: Resultado[] | null;
}

function Grafico({ h }: { h: Oferta[] }) {
  if (h.length < 2) return <p className="nota">Só apareceu uma vez até agora. O gráfico aparece quando o produto for postado de novo.</p>;
  const W = 620, H = 180, P = 40, PE = 132; // PE: espaço à esquerda para os rótulos de preço (cabe a fonte maior do celular)
  const ps = h.map((x) => x.preco);
  const lo = Math.min(...ps), hi = Math.max(...ps);
  const t0 = new Date(h[0].data).getTime();
  const t1 = Math.max(new Date(h[h.length - 1].data).getTime(), t0 + 1);
  const X = (d: string) => PE + ((new Date(d).getTime() - t0) / (t1 - t0)) * (W - PE - P / 2);
  const Y = (v: number) => (hi === lo ? H / 2 : H - P / 1.5 - ((v - lo) / (hi - lo)) * (H - P * 1.5));
  const pts = h.map((x) => `${X(x.data).toFixed(1)},${Y(x.preco).toFixed(1)}`).join(" ");
  return (
    <svg className="graf" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Gráfico do preço ao longo do tempo">
      <line x1={PE - 6} x2={W - P / 2} y1={Y(hi)} y2={Y(hi)} stroke="var(--line)" strokeDasharray="3 4" />
      <line x1={PE - 6} x2={W - P / 2} y1={Y(lo)} y2={Y(lo)} stroke="var(--line)" strokeDasharray="3 4" />
      <polyline className="pd-linha" points={pts} fill="none" stroke="var(--acc)" strokeWidth="2" strokeLinejoin="round" pathLength={1} />
      {h.map((x, i) => (
        <circle key={i} cx={X(x.data)} cy={Y(x.preco)} r="3.5" fill="var(--acc)"><title>{`${brl(x.preco)} · ${x.loja ?? ""} · ${quando(x.data)}`}</title></circle>
      ))}
      <text x={PE - 14} y={Y(hi) + 4} textAnchor="end">{brl(hi)}</text>
      {hi !== lo && <text x={PE - 14} y={Y(lo) + 4} textAnchor="end">{brl(lo)}</text>}
    </svg>
  );
}

/** Texto do post com os links clicáveis (sem HTML: o texto vem do Telegram). */
function TextoPost({ texto }: { texto: string }) {
  const partes: ReactNode[] = [];
  let ultimo = 0;
  for (const m of texto.matchAll(/https?:\/\/[^\s<>()"']+/g)) {
    partes.push(texto.slice(ultimo, m.index));
    partes.push(<a key={m.index} href={m[0]} target="_blank" rel="noopener noreferrer">{m[0]}</a>);
    ultimo = m.index + m[0].length;
  }
  partes.push(texto.slice(ultimo));
  return <div className="pd-post">{partes}</div>;
}

interface Props {
  o: Oferta;
  pc: ItemPC[];
  onAddPc: (o: Oferta) => void;
  onFechar: () => void;
}

export function ProdutoModal({ o: inicial, pc, onAddPc, onFechar }: Props) {
  const [d, setD] = useState<Detalhe | null>(null);
  const [erro, setErro] = useState("");
  const [adicionado, confirmar] = useConfirmacao();
  // o Meu PC de quando o modal abriu: adicionar a peça por aqui não deve fazer ela conflitar consigo mesma
  const [pcJson] = useState(() => JSON.stringify(paraCompat(pc)));

  useEffect(() => {
    let vivo = true;
    api<Detalhe>("/api/produto", { method: "POST", json: { canal: inicial.canal, msg_id: inicial.msg_id, pc: JSON.parse(pcJson) } })
      .then((r) => {
        if (!vivo) return;
        if (r.ok) setD(r);
        else setErro(r.erro ?? "Não consegui carregar os detalhes.");
      })
      .catch(() => vivo && setErro("Não consegui falar com o servidor."));
    return () => {
      vivo = false;
    };
  }, [inicial.canal, inicial.msg_id, pcJson]);

  // mostra na hora o que o card já tinha; o resto entra quando a API responde
  const o: Oferta = d ? { ...inicial, ...d.oferta } : inicial;
  const h = d?.historico ?? [];
  const menor = h.length ? Math.min(...h.map((x) => x.preco)) : null;
  // os pontos do resumo (ofertas que já passaram do prazo) valem por todos os posts daquele dia
  const vezes = h.reduce((s, x) => s + (x.vezes ?? 1), 0);
  const ehMenor = vezes > 1 && menor != null && o.preco <= menor;
  const lojas = new Set(h.map((x) => x.loja).filter(Boolean)).size;
  const compatRelevante = d?.compat?.filter((c) => c.nivel !== "info" || !c.falta) ?? null;

  return (
    <>
      <div className="p-topo">
        <span className="cat-tag">{o.categoria}</span>
        <Fechar onClick={onFechar} />
      </div>

      <div className="pd-topo">
        <div className={`pd-img${o.imagem ? "" : " vazio"}`} style={o.imagem ? { backgroundImage: `url("${o.imagem}")` } : undefined}>
          {!o.imagem && <Ic n="caixa" />}
          {ehMenor && <div className="selos"><span className="selo min"><Ic n="desce" />Menor preço</span></div>}
        </div>
        <div className="pd-info">
          <h2 className="pd-titulo">{o.titulo}</h2>
          <div className="preco-bloco">
            <div className="preco pd-preco">
              {brl(o.preco)}
              {o.forma_pagamento && <small>{FORMA[o.forma_pagamento]}</small>}
              {o.preco_antigo ? <s>{brl(o.preco_antigo)}</s> : null}
            </div>
            {o.preco_parcelado != null && o.preco_parcelado !== o.preco && <div className="parc">ou <ParcTxt o={o} /></div>}
            {o.preco_antigo ? (
              <div className="parc pd-desconto">{Math.round((1 - o.preco / o.preco_antigo) * 100)}% abaixo do preço “de”</div>
            ) : null}
          </div>
          {(o.compat || o.cupom) && (
            <div className="linha-extra"><CompatTag n={o.compat} />{o.cupom && <CupomBtn cupom={o.cupom} dica="Esse preço precisa do cupom. Clique para copiar" />}</div>
          )}
          <Specs specs={o.specs} />
          <div className="meta">
            {o.loja && <><b>{o.loja}</b> · </>}{nomeCanal(o.canal)} · {quando(o.data)}<LinkCanal o={o} />
          </div>
          <div className="pd-acoes">
            {o.link && <a className="btn pri" href={lk(o)} target="_blank" rel="noopener noreferrer">Ver oferta na loja <Ic n="externo" /></a>}
            <button className="btn" onClick={() => { onAddPc(o); confirmar(); }}>
              <span className="t-icon-swap" data-state={adicionado ? "b" : "a"}>
                <span className="t-icon" data-icon="a"><Ic n="mais" /></span>
                <span className="t-icon" data-icon="b"><Ic n="ok" /></span>
              </span>
              {adicionado ? "Adicionado" : "Meu PC"}
            </button>
          </div>
        </div>
      </div>

      {erro && <p className="mt-erro">{erro}</p>}
      {!d && !erro && <p className="nota"><Shimmer texto="Carregando histórico e post original…" /></p>}

      {d && compatRelevante && compatRelevante.length > 0 && (
        <section className="pd-secao">
          <h3>Com o seu Meu PC</h3>
          <MsgsCompat lista={compatRelevante} />
        </section>
      )}

      {d && (
        <section className="pd-secao">
          <h3>
            Histórico de preço
            <span className="meta">
              {vezes > 1 ? `apareceu ${vezes} vezes${lojas > 1 ? ` em ${lojas} lojas` : ""} · menor ${brl(menor)}` : "primeira vez"}
            </span>
          </h3>
          <Grafico h={h} />
          {h.length > 1 && (
            <table>
              <thead><tr><th>Quando</th><th>Loja</th><th>Canal</th><th>Cupom</th><th className="n">Preço</th></tr></thead>
              <tbody>
                {[...h].reverse().map((x) => {
                  const esta = x.canal === o.canal && x.msg_id === o.msg_id;
                  // resumo: msg_id 0, um por dia + canal + loja
                  const chave = x.msg_id ? `${x.canal}/${x.msg_id}` : `r/${x.canal}/${x.loja}/${x.data}`;
                  return (
                    <tr key={chave} className={esta ? "pd-esta" : undefined}>
                      <td>
                        {x.msg_id ? quando(x.data) : new Date(x.data).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" })}
                        {esta && <span className="spec pd-marca">esta</span>}
                        {(x.vezes ?? 1) > 1 && <span className="spec" title="Posts desse dia (o preço é o menor deles)">{x.vezes}×</span>}
                      </td>
                      <td>{x.loja || "—"}</td><td>{nomeCanal(x.canal)}</td><td>{x.cupom || ""}</td>
                      <td className="n">
                        {x.preco === menor && <span className="pd-min" title="Menor preço já visto"><Ic n="desce" /></span>}
                        {x.link ? <a href={lk(x)} target="_blank" rel="noopener noreferrer">{brl(x.preco)}</a> : brl(x.preco)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      )}

      {d && (
        <section className="pd-secao">
          <h3>
            {ehAmazonApi(o.canal) ? "Dados da Amazon" : "Post original"}
            {!ehAmazonApi(o.canal) && (
              <a className="sub" href={`https://t.me/${o.canal}/${o.msg_id}`} target="_blank" rel="noopener noreferrer">abrir no Telegram <Ic n="externo" /></a>
            )}
          </h3>
          <TextoPost texto={d.oferta.texto} />
        </section>
      )}
    </>
  );
}
