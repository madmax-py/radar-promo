"use client";
import { useEffect, useMemo, useState } from "react";
import type { Resultado } from "@/lib/compat";
import { Ic } from "./Icones";
import { CompatTag, CupomBtn, Fechar, Miniatura, MsgsCompat, ParcTxt, Shimmer, Specs } from "./Pecas";
import { api, brl, DICA_EST, itemPC, lk, paraCompat, PC_CATS, quando, type ItemPC, type Oferta, type Prefs } from "./util";

const ORD = { erro: 0, aviso: 1, info: 2, ok: 3 } as const;
const PRINCIPAIS = ["Processador", "Placa-mãe", "Memória RAM", "Placa de vídeo", "SSD / HD", "Fonte", "Gabinete"];

interface Props {
  pc: ItemPC[];
  logado: boolean;
  onMudar: (l: ItemPC[]) => void;
  prefsTroca?: Prefs["troca"];
  onPrefsTroca: (p: NonNullable<Prefs["troca"]>) => void;
  onFechar: () => void;
}

/** Gaveta do Meu PC. Dentro dela, "Trocar" abre a lista de ofertas da mesma categoria. */
export function MeuPC({ pc, logado, onMudar, prefsTroca, onPrefsTroca, onFechar }: Props) {
  const [troca, setTroca] = useState<number | null>(null);
  const ordenado = useMemo(() => [...pc].sort((a, b) => PC_CATS.indexOf(a.categoria) - PC_CATS.indexOf(b.categoria)), [pc]);

  // peças sem imagem (vindas de versões antigas): busca a foto do post pelo título, uma vez
  useEffect(() => {
    const faltam = [...new Set(pc.filter((x) => x.imagem === undefined).map((x) => x.titulo))];
    if (!faltam.length) return;
    api<Record<string, string>>("/api/imagens", { method: "POST", json: { titulos: faltam } })
      .then((mapa) => onMudar(pc.map((x) => (x.imagem !== undefined ? x : { ...x, imagem: mapa[x.titulo] ?? null }))))
      .catch(() => {});
  }, [pc, onMudar]);

  if (troca != null && ordenado[troca]) {
    return (
      <Troca
        atual={ordenado[troca]}
        resto={ordenado.filter((_, k) => k !== troca)}
        prefs={prefsTroca ?? { dias: "30", compat: true }}
        onPrefs={onPrefsTroca}
        onEscolher={(o) => {
          const l = [...ordenado];
          l[troca] = itemPC(o);
          onMudar(l);
          setTroca(null);
        }}
        onVoltar={() => setTroca(null)}
        onFechar={onFechar}
      />
    );
  }
  return (
    <Lista l={ordenado} logado={logado} onTrocar={setTroca} onRemover={(i) => onMudar(ordenado.filter((_, k) => k !== i))} onFechar={onFechar} />
  );
}

function Lista({ l, logado, onTrocar, onRemover, onFechar }: {
  l: ItemPC[]; logado: boolean; onTrocar: (i: number) => void; onRemover: (i: number) => void; onFechar: () => void;
}) {
  const [cp, setCp] = useState<{ resultado: Resultado[]; specs: string[][] }>({ resultado: [], specs: [] });
  const chave = JSON.stringify(paraCompat(l));
  useEffect(() => {
    let vivo = true;
    api<{ resultado: Resultado[]; specs: string[][] }>("/api/compat", { method: "POST", json: { itens: JSON.parse(chave) } })
      .then((r) => vivo && r.resultado && setCp(r)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [chave]);

  const pior = (i: number) =>
    cp.resultado.some((r) => r.nivel === "erro" && r.itens.includes(i)) ? "erro"
      : cp.resultado.some((r) => r.nivel === "aviso" && r.itens.includes(i)) ? "aviso" : "";
  const res = [...cp.resultado].sort((a, b) => ORD[a.nivel] - ORD[b.nivel]);
  const nErr = res.filter((r) => r.nivel === "erro").length;
  const nAv = res.filter((r) => r.nivel === "aviso").length;
  const tem = new Set(l.map((x) => x.categoria));
  if (tem.has("Kit CPU + placa")) ["Processador", "Placa-mãe"].forEach((c) => tem.add(c));
  const faltam = PRINCIPAIS.filter((c) => !tem.has(c));
  const estimado = l.some((x) => x.parcelado_estimado !== false);

  return (
    <>
      <div className="p-topo"><h2><Ic n="pc" />Meu PC</h2><Fechar onClick={onFechar} /></div>
      {l.length ? l.map((x, i) => (
        <div key={i} className={`pc-item ${pior(i)}`}>
          <Miniatura imagem={x.imagem} />
          <div className="info">
            <span className="cat">{x.categoria}{x.loja ? " · " + x.loja : ""}</span>
            {x.link ? <a href={x.link} target="_blank" rel="noopener noreferrer">{x.titulo}</a> : x.titulo}
            {x.cupom && <div className="linha-tags"><CupomBtn cupom={x.cupom} dica="Esse preço precisa do cupom. Clique para copiar" /></div>}
            <Specs specs={cp.specs[i]} />
          </div>
          <div className="v">
            <b>{brl(x.preco)}</b>
            {x.preco_parcelado != null && x.preco_parcelado !== x.preco && <span className="sub"><ParcTxt o={x} /></span>}
          </div>
          <div className="acts">
            <button className="btn sm" title="Escolher outra oferta para esta peça" onClick={() => onTrocar(i)}><Ic n="trocar" />Trocar</button>
            <button className="btn sm ico" title="Remover" aria-label="Remover" onClick={() => onRemover(i)}><Ic n="x" /></button>
          </div>
        </div>
      )) : <p className="nota">Use “+ PC” nas ofertas, ou o botão Montar, para montar seu computador aqui.</p>}
      <div className="resumo">
        <div className="lin grande"><span>Total à vista/Pix</span><span>{brl(l.reduce((a, x) => a + (x.preco || 0), 0))}</span></div>
        {l.length > 0 && (
          <div className="lin media">
            <span>No cartão</span>
            <span title={estimado ? `Parte dos valores é estimada. ${DICA_EST}` : undefined}>
              {estimado ? "≈ " : ""}{brl(l.reduce((a, x) => a + (x.preco_parcelado ?? x.preco ?? 0), 0))}
            </span>
          </div>
        )}
      </div>
      {faltam.length
        ? <div className="faltam"><Ic n="info" /><span>Ainda falta: {faltam.join(", ")}</span></div>
        : <div className="faltam ok"><Ic n="ok" /><span>Todas as peças principais escolhidas.</span></div>}
      {(l.length >= 2 || res.length > 0) && (
        <div className="compat">
          <h3>Compatibilidade{" "}
            {nErr ? <span className="tag c-erro"><Ic n="erro" />{nErr} problema{nErr > 1 ? "s" : ""}</span>
              : nAv ? <span className="tag c-aviso"><Ic n="aviso" />{nAv} ponto{nAv > 1 ? "s" : ""} de atenção</span>
                : <span className="tag c-ok"><Ic n="ok" />tudo certo até aqui</span>}
          </h3>
          <MsgsCompat lista={res} />
          <p className="nota">Verificação automática pelo título dos anúncios. É uma ajuda, não garantia: confira as especificações antes de comprar.</p>
        </div>
      )}
      <p className="nota">Confira sempre o preço no link antes de comprar. Ofertas expiram rápido.
        {logado ? " O Meu PC fica salvo na sua conta." : " O Meu PC fica salvo neste navegador; ao entrar na sua conta, ele vai junto."}</p>
    </>
  );
}

interface PropsTroca {
  atual: ItemPC;
  resto: ItemPC[];
  prefs: NonNullable<Prefs["troca"]>;
  onPrefs: (p: NonNullable<Prefs["troca"]>) => void;
  onEscolher: (o: Oferta) => void;
  onVoltar: () => void;
  onFechar: () => void;
}

function Troca({ atual, resto, prefs, onPrefs, onEscolher, onVoltar, onFechar }: PropsTroca) {
  const [q, setQ] = useState("");
  const [qAtrasado, setQAtrasado] = useState("");
  const [lista, setLista] = useState<Oferta[] | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setQAtrasado(q), 250);
    return () => clearTimeout(t);
  }, [q]);
  const pcJson = JSON.stringify(paraCompat(resto));
  useEffect(() => {
    let vivo = true;
    const p = new URLSearchParams({ categoria: atual.categoria, q: qAtrasado, dias: prefs.dias, ordem: "preco", limite: "300" });
    if (resto.length) {
      p.set("pc", pcJson);
      if (prefs.compat) p.set("so_compat", "1");
    }
    for (const [k, v] of [...p]) if (!v) p.delete(k);
    api<Oferta[]>("/api/ofertas?" + p)
      .then((r) => {
        if (!vivo) return;
        const vistos = new Set<string>(); // já vem do mais barato: fica a melhor de cada produto
        setErro(false);
        setLista(r.filter((o) => !vistos.has(o.chave) && !!vistos.add(o.chave))
          .sort((a, b) => (a.preco_parcelado ?? a.preco) - (b.preco_parcelado ?? b.preco)).slice(0, 60));
      })
      .catch(() => vivo && setErro(true));
    return () => {
      vivo = false;
    };
    // resto.length entra pelo pcJson
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atual.categoria, qAtrasado, prefs.dias, prefs.compat, pcJson]);

  return (
    <>
      <div className="p-topo">
        <button className="btn sm ico" title="Voltar ao Meu PC" aria-label="Voltar ao Meu PC" onClick={onVoltar}><Ic n="esq" /></button>
        <h2>Trocar {atual.categoria.toLowerCase()}</h2><Fechar onClick={onFechar} />
      </div>
      <div className="tr-atual">Atual: {atual.titulo} · <b>{brl(atual.preco)}</b>{atual.loja ? " · " + atual.loja : ""}</div>
      <div className="tr-filtros">
        <input className="campo" type="search" placeholder="Filtrar: 5060, b550, 750w, kingston…" aria-label="Filtrar ofertas"
          value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="campo" aria-label="Período" value={prefs.dias} onChange={(e) => onPrefs({ ...prefs, dias: e.target.value })}>
          {[["7", "7 dias"], ["15", "15 dias"], ["30", "30 dias"], ["60", "60 dias"], ["", "Tudo"]].map(([v, n]) => <option key={v} value={v}>{n}</option>)}
        </select>
        <label className="chk" title="Esconde o que não encaixa com as outras peças do Meu PC">
          <input type="checkbox" checked={prefs.compat} onChange={(e) => onPrefs({ ...prefs, compat: e.target.checked })} /> Só compatíveis
        </label>
      </div>
      <p className="nota" style={{ margin: 0 }}>Mais barato no cartão primeiro · uma oferta por produto.</p>
      <div>
        {erro ? <p className="mt-erro">Não consegui falar com o servidor.</p>
          : !lista ? <p className="nota"><Shimmer texto="Carregando…" /></p>
            : !lista.length ? <p className="nota">Nenhuma oferta encontrada. Tente um período maior ou desmarque &quot;Só compatíveis&quot;.</p>
              : lista.map((o) => (
                <div key={`${o.canal}/${o.msg_id}`} className="pc-item">
                  <Miniatura imagem={o.imagem} />
                  <div className="info">
                    <span className="cat">{o.loja ? o.loja + " · " : ""}{quando(o.data)}</span>
                    <a href={lk(o)} target="_blank" rel="noopener noreferrer">{o.titulo}</a>
                    {(o.compat || o.cupom) && <div className="linha-tags"><CompatTag n={o.compat} curto />{o.cupom && <CupomBtn cupom={o.cupom} />}</div>}
                    <Specs specs={o.specs} />
                  </div>
                  <div className="v"><b>{brl(o.preco)}</b><span className="sub"><ParcTxt o={o} /></span></div>
                  <div className="acts"><button className="btn sm pri" onClick={() => onEscolher(o)}>Escolher</button></div>
                </div>
              ))}
      </div>
    </>
  );
}
