"use client";
import { useState, type FormEvent } from "react";
import type { RespostaMontagem } from "@/lib/montador";
import { Ic } from "./Icones";
import { CupomBtn, Fechar, LinkCanal, Miniatura, MsgsCompat, Shimmer } from "./Pecas";
import { api, brl, DICA_EST, FORMA, lk, quando, type Oferta, type Prefs } from "./util";

type Form = NonNullable<Prefs["montador"]>;
type Ok = Extract<RespostaMontagem, { ok: true }>;
type Item = Ok["itens"][number];

/** Valor de um item: o do modo escolhido em destaque, o outro ao lado. */
function ValorItem({ x, parcelado }: { x: Item; parcelado: boolean }) {
  const q = x.quantidade;
  const dica = x.parcelado_estimado ? DICA_EST : undefined;
  const cartao = `${x.parcelado_estimado ? "≈ " : ""}${brl((x.preco_parcelado ?? x.preco) * q)}`;
  const forma = x.forma_pagamento ? FORMA[x.forma_pagamento as keyof typeof FORMA] : "";
  const avista = brl(x.preco_avista * q) + (forma ? ` ${forma}` : "");
  return parcelado ? (
    <><b title={dica}>{cartao}</b><span className="sub">no cartão{x.parcelas ? ` em ${x.parcelas}x` : ""} · {avista}</span></>
  ) : (
    <><b>{brl(x.preco_avista * q)}</b><span className="sub" title={dica}>{forma ? forma + " · " : ""}{cartao} no cartão</span></>
  );
}

interface Props {
  inicial?: Form;
  onPrefs: (f: Form) => void;
  onUsar: (itens: Oferta[]) => void;
  onFechar: () => void;
}

export function MontadorPainel({ inicial, onPrefs, onUsar, onFechar }: Props) {
  const [f, setF] = useState<Form>(inicial ?? { orcamento: "", dias: "7", gpu: true, parcelado: true });
  const [r, setR] = useState<RespostaMontagem | null>(null);
  const [carregando, setCarregando] = useState(false);

  async function gerar(e: FormEvent) {
    e.preventDefault();
    onPrefs(f);
    setCarregando(true);
    try {
      const q = new URLSearchParams({ orcamento: f.orcamento, dias: f.dias, gpu: f.gpu ? "1" : "0", parcelado: f.parcelado ? "1" : "0" });
      setR(await api<RespostaMontagem>("/api/montar?" + q));
    } catch {
      setR({ ok: false, erro: "Não consegui falar com o servidor. O Next está rodando?" });
    } finally {
      setCarregando(false);
    }
  }

  return (
    <>
      <div className="p-topo"><h2><Ic n="montar" />Montar PC automaticamente</h2><Fechar onClick={onFechar} /></div>
      <p className="desc">Escolhe, entre as ofertas do período, o PC mais forte que cabe no orçamento, com peças compatíveis entre si.</p>
      <form className="mt-form" onSubmit={gerar}>
        <label className="rot">Orçamento máximo (R$)
          <input className="campo num" type="number" min={500} step={50} required autoFocus placeholder="ex.: 5000"
            value={f.orcamento} onChange={(e) => setF({ ...f, orcamento: e.target.value })} />
        </label>
        <label className="rot">Ofertas dos últimos
          <select className="campo" value={f.dias} onChange={(e) => setF({ ...f, dias: e.target.value })}>
            {[1, 3, 7, 15, 30, 60].map((d) => <option key={d} value={String(d)}>{d === 1 ? "1 dia" : `${d} dias`}</option>)}
          </select>
        </label>
        <div className="chks">
          <label className="chk"><input type="checkbox" checked={f.gpu} onChange={(e) => setF({ ...f, gpu: e.target.checked })} /> Incluir placa de vídeo</label>
          <label className="chk" title="O orçamento e a escolha das peças passam a usar o total no cartão">
            <input type="checkbox" checked={f.parcelado} onChange={(e) => setF({ ...f, parcelado: e.target.checked })} /> Vou parcelar
          </label>
        </div>
        <button className="btn pri" disabled={carregando}>Gerar</button>
      </form>
      <div className="mtres">
        {carregando && <p className="nota"><Shimmer texto="Procurando a melhor combinação…" /></p>}
        {!carregando && r && !r.ok && <p className="mt-erro">{r.erro}</p>}
        {!carregando && r?.ok && <Resultado r={r} onUsar={() => onUsar(r.itens.flatMap((x) => Array.from({ length: x.quantidade }, () => x as unknown as Oferta)))} />}
      </div>
    </>
  );
}

function Resultado({ r, onUsar }: { r: Ok; onUsar: () => void }) {
  const est = r.parcelado_estimado ? <span title={DICA_EST}>≈ </span> : null;
  return (
    <>
      {r.itens.map((x, i) => (
        <div key={i} className="pc-item">
          <Miniatura imagem={x.imagem} />
          <div className="info">
            <span className="cat">{x.categoria}{x.loja ? " · " + x.loja : ""} · {quando(x.data)}</span>
            <a href={lk(x)} target="_blank" rel="noopener noreferrer">{x.quantidade > 1 ? `${x.quantidade}× ` : ""}{x.titulo}</a>
            {(x.cupom || (x.link_direto && x.link_direto !== x.link)) && (
              <div className="linha-tags">
                {x.cupom && <CupomBtn cupom={x.cupom} dica="Esse preço precisa do cupom. Clique para copiar" />}
                <span className="cat"><LinkCanal o={x} /></span>
              </div>
            )}
          </div>
          <div className="v"><ValorItem x={x} parcelado={r.parcelado} /></div>
        </div>
      ))}
      <div className="mt-resumo">
        <div>
          <div className="tot">{r.parcelado ? est : null}{brl(r.total)}</div>
          <div className="sub">
            {r.parcelado ? <>no cartão · {brl(r.total_avista)} à vista/Pix</> : <>à vista/Pix · {est}{brl(r.total_parcelado)} no cartão</>}
            {" "}· sobram {brl(r.sobra)}
          </div>
        </div>
        <div className="sub" title="RTX 4060 + Ryzen 5 5600 ≈ 100">
          Desempenho estimado <b style={{ color: "var(--txt)", fontSize: 14 }}>{r.nota}</b>
          {r.nota_gpu ? <><br />vídeo {r.nota_gpu} · processador {r.nota_cpu}</> : null}
        </div>
        <button className="btn pri" onClick={onUsar}>Usar no Meu PC</button>
      </div>
      {r.compat.length > 0 && <div className="compat"><MsgsCompat lista={r.compat} /></div>}
      <p className="nota">
        Usa o menor preço de cada peça no período. Ofertas antigas podem ter acabado: confira cada link antes de comprar.
        &quot;Usar no Meu PC&quot; substitui a lista atual.
      </p>
    </>
  );
}
