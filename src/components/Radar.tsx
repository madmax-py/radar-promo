"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Usuario } from "@/lib/auth";
import { AlertasPainel, alertasPadrao, notificar, passaFiltro } from "./AlertasPainel";
import { CanaisPainel } from "./CanaisPainel";
import { Cartao } from "./Cartao";
import { Ic, SpriteIcones } from "./Icones";
import { CuponsLista, type CupomTela } from "./Cupons";
import { Login } from "./Login";
import { MeuPC } from "./MeuPC";
import { MontadorPainel } from "./MontadorPainel";
import { ProdutoModal } from "./ProdutoModal";
import { Painel, Shimmer } from "./Pecas";
import { api, brl, HW_PADRAO, itemPC, paraCompat, quando, type Alertas, type ItemPC, type Oferta, type Prefs } from "./util";

interface Dados {
  meu_pc: ItemPC[];
  alertas: Alertas | null;
  prefs: Prefs;
  ultima_visita: string | null;
}
interface Filtros {
  hardware: string[];
  categoria: { v: string; n: number }[];
  loja: { v: string; n: number }[];
  canal: { v: string; n: number }[];
  ultima_oferta: string | null;
}

// ---------------------------------------------------------- visitante: os dados ficam neste navegador
const CHAVE_LOCAL = "radar:visitante";
const VAZIO: Dados = { meu_pc: [], alertas: null, prefs: {}, ultima_visita: null };

function lerLocal(): Dados {
  try {
    const d = JSON.parse(localStorage.getItem(CHAVE_LOCAL) ?? "null");
    return d && typeof d === "object" ? { ...VAZIO, ...d, meu_pc: Array.isArray(d.meu_pc) ? d.meu_pc : [] } : VAZIO;
  } catch {
    return VAZIO;
  }
}
function salvarLocal(campos: Partial<Dados>) {
  try {
    localStorage.setItem(CHAVE_LOCAL, JSON.stringify({ ...lerLocal(), ...campos }));
  } catch {
    // navegação privada ou armazenamento cheio: segue só na memória
  }
}

/**
 * Ao entrar: o que o visitante montou neste navegador vai para a conta, campo a campo, só onde a conta
 * ainda está vazia (não sobrescreve nada). O que foi levado sai do navegador.
 */
async function levarParaConta(conta: Dados): Promise<Dados> {
  const local = lerLocal();
  const campos: Partial<Dados> = {};
  if (local.meu_pc.length && !conta.meu_pc?.length) campos.meu_pc = local.meu_pc;
  if (local.alertas && !conta.alertas) campos.alertas = local.alertas;
  if (Object.keys(local.prefs ?? {}).length && !Object.keys(conta.prefs ?? {}).length) campos.prefs = local.prefs;
  if (!Object.keys(campos).length) return conta;
  const r = await api<{ ok: boolean }>("/api/usuario", { method: "PUT", json: campos }).catch(() => null);
  if (!r?.ok) return conta;
  try {
    localStorage.removeItem(CHAVE_LOCAL);
  } catch {}
  return { ...conta, ...campos };
}

/** Conta a visita (uma vez por carregamento) e manda o site de origem para o painel de admin. */
let visitaContada = false;
function contarVisita() {
  if (visitaContada) return;
  visitaContada = true;
  api("/api/acesso", { method: "POST", json: { origem: document.referrer } }).catch(() => {});
}

type Reabrir = "canais" | "alertas" | "montar" | null;
type Aba = NonNullable<Prefs["aba"]>;

/** Entrada: confere a sessão e abre o site, logado ou como visitante. */
export function Radar() {
  const [usuario, setUsuario] = useState<Usuario | null | undefined>(undefined);
  const [reabrir, setReabrir] = useState<Reabrir>(null); // painel que estava aberto quando pediu o login
  const conferir = useCallback(() => {
    api<{ usuario: Usuario | null }>("/api/auth/eu").then((r) => setUsuario(r.usuario)).catch(() => setUsuario(null));
  }, []);
  useEffect(() => {
    conferir();
    contarVisita();
    const sair = () => setUsuario(null);
    window.addEventListener("radar:sair", sair);
    return () => window.removeEventListener("radar:sair", sair);
  }, [conferir]);

  return (
    <>
      <SpriteIcones />
      {usuario === undefined ? <p className="carregando"><Shimmer texto="Carregando…" /></p>
        : <ComDados key={usuario?.id ?? "visitante"} usuario={usuario} reabrir={reabrir}
          onEntrou={(r) => {
            setReabrir(r);
            conferir();
          }}
          onSair={async () => {
            await api("/api/auth/sair", { method: "POST" }).catch(() => {});
            setReabrir(null);
            setUsuario(null);
          }} />}
    </>
  );
}

interface PropsDados {
  usuario: Usuario | null;
  reabrir: Reabrir;
  onEntrou: (reabrir: Reabrir) => void;
  onSair: () => void;
}

function ComDados({ usuario, ...resto }: PropsDados) {
  // visitante lê do navegador na hora; conta busca no servidor (e recebe o que o visitante tinha montado)
  const [dados, setDados] = useState<Dados | null>(() => (usuario ? null : lerLocal()));
  useEffect(() => {
    if (!usuario) return;
    api<Dados>("/api/usuario").then(levarParaConta).then(setDados).catch(() => {});
  }, [usuario]);
  if (!dados) return <p className="carregando"><Shimmer texto="Carregando…" /></p>;
  return <Site usuario={usuario} dados={dados} {...resto} />;
}

function useAtrasado<T>(valor: T, ms = 250) {
  const [v, setV] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setV(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return v;
}

const salvarConta = (campos: Partial<Dados>) => api("/api/usuario", { method: "PUT", json: campos }).catch(() => {});

type PainelAberto =
  | { t: "alertas" } | { t: "montar" } | { t: "canais" } | { t: "produto"; o: Oferta }
  | { t: "login"; motivo?: string; depois?: Reabrir }
  | null;

function Site({ usuario, dados, reabrir, onEntrou, onSair }: PropsDados & { dados: Dados }) {
  const salvar = usuario ? salvarConta : salvarLocal;
  const visitaAnterior = dados.ultima_visita; // "novo" = chegou depois da sua última visita
  const [pc, setPc] = useState<ItemPC[]>(dados.meu_pc ?? []);
  const [prefs, setPrefs] = useState<Prefs>(dados.prefs ?? {});
  const [filtros, setFiltros] = useState<Filtros | null>(null);
  const hw = filtros?.hardware ?? HW_PADRAO;
  const [alertas, setAlertas] = useState<Alertas>(dados.alertas ?? alertasPadrao(HW_PADRAO));

  const [aba, setAba] = useState<Aba>(prefs.aba ?? "hardware");
  const [categoria, setCategoria] = useState("");
  const [q, setQ] = useState("");
  const [loja, setLoja] = useState("");
  const [canal, setCanal] = useState("");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [dias, setDias] = useState("7");
  const [ordem, setOrdem] = useState("");
  const [soCompat, setSoCompat] = useState(false);
  const [ofertas, setOfertas] = useState<Oferta[] | null>(null);
  const [cupons, setCupons] = useState<CupomTela[] | null>(null);
  const [recarga, setRecarga] = useState(0);
  const [painel, setPainel] = useState<PainelAberto>(reabrir ? { t: reabrir } : null);
  const [gaveta, setGaveta] = useState(false);
  const [verFiltros, setVerFiltros] = useState(false); // no celular os filtros ficam recolhidos

  const mudarPc = useCallback((l: ItemPC[]) => {
    setPc(l);
    salvar({ meu_pc: l });
  }, [salvar]);
  const prefsRef = useRef(prefs);
  const mudarPrefs = useCallback((p: Partial<Prefs>) => {
    const novo = { ...prefsRef.current, ...p };
    prefsRef.current = novo;
    setPrefs(novo);
    salvar({ prefs: novo });
  }, [salvar]);
  const fechar = useCallback(() => {
    setPainel(null);
    setGaveta(false);
  }, []);

  // ---------------------------------------------------------- filtros (categorias, lojas, canais)
  const carregarFiltros = useCallback(() => api<Filtros>("/api/filtros").then(setFiltros), []);
  useEffect(() => {
    api<Filtros>("/api/filtros").then(setFiltros).catch(() => {});
    const t = setInterval(() => {
      carregarFiltros().catch(() => {});
      setRecarga((n) => n + 1);
    }, 5 * 60_000);
    return () => clearInterval(t);
  }, [carregarFiltros]);

  // ---------------------------------------------------------- busca
  const qA = useAtrasado(q), minA = useAtrasado(min), maxA = useAtrasado(max);
  const pcJson = JSON.stringify(paraCompat(pc));
  useEffect(() => {
    if (aba !== "cupons") return;
    let vivo = true;
    const p = new URLSearchParams({ q: qA, loja, canal, dias });
    for (const [k, v] of [...p]) if (!v) p.delete(k);
    api<CupomTela[]>("/api/cupons?" + p).then((r) => vivo && Array.isArray(r) && setCupons(r)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [aba, qA, loja, canal, dias, recarga]);
  useEffect(() => {
    if (aba === "cupons") return;
    let vivo = true;
    const p = new URLSearchParams({ q: qA, categoria: aba === "tudo" ? categoria : "", loja, canal, min: minA, max: maxA, dias, ordem });
    if (aba === "hardware") {
      p.set("grupo", "hardware");
      p.set("limite", "500");
    }
    if (pcJson !== "[]") {
      p.set("pc", pcJson);
      if (soCompat) p.set("so_compat", "1");
    }
    for (const [k, v] of [...p]) if (!v) p.delete(k);
    api<Oferta[]>("/api/ofertas?" + p).then((r) => vivo && Array.isArray(r) && setOfertas(r)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [aba, categoria, qA, loja, canal, minA, maxA, dias, ordem, soCompat, pcJson, recarga]);

  // ---------------------------------------------------------- última visita
  const logado = !!usuario;
  useEffect(() => {
    const marcar = () => (logado ? navigator.sendBeacon("/api/usuario/visita") : salvarLocal({ ultima_visita: new Date().toISOString() }));
    const vis = () => document.hidden && marcar();
    document.addEventListener("visibilitychange", vis);
    addEventListener("pagehide", marcar);
    return () => {
      document.removeEventListener("visibilitychange", vis);
      removeEventListener("pagehide", marcar);
    };
  }, [logado]);

  // ---------------------------------------------------------- alertas (notificação do navegador)
  const marco = useRef<string | null>(null); // data da última oferta já avisada
  const alertasRef = useRef(alertas);
  useEffect(() => {
    alertasRef.current = alertas;
  }, [alertas]);
  useEffect(() => {
    if (filtros && !marco.current) marco.current = filtros.ultima_oferta || new Date().toISOString();
  }, [filtros]);
  useEffect(() => {
    const t = setInterval(async () => {
      const a = alertasRef.current;
      if (!a.ativo || !("Notification" in window) || Notification.permission !== "granted" || !marco.current) return;
      const novos = await api<Oferta[]>("/api/ofertas?grupo=hardware&limite=200&desde=" + encodeURIComponent(marco.current)).catch(() => []);
      if (!novos.length) return;
      marco.current = novos.reduce((m, o) => (o.data > m ? o.data : m), marco.current);
      const bons = novos.filter((o) => passaFiltro(a, o));
      bons.slice(0, 5).forEach(notificar);
      if (bons.length > 5) new Notification(`+${bons.length - 5} ofertas de hardware`, { body: "Abra o Radar para ver todas." });
      if (bons.length) setRecarga((n) => n + 1);
    }, 2 * 60_000);
    return () => clearInterval(t);
  }, []);

  // ---------------------------------------------------------- tela
  const ehNovo = useCallback((o: Oferta) => !!visitaAnterior && new Date(o.data) > new Date(visitaAnterior), [visitaAnterior]);
  const lista = useMemo(() => ofertas ?? [], [ofertas]);
  const novos = aba === "cupons" ? 0 : lista.filter(ehNovo).length;
  const addPc = useCallback((o: Oferta) => mudarPc([...pc, itemPC(o)]), [pc, mudarPc]);
  const abrirProduto = useCallback((o: Oferta) => setPainel({ t: "produto", o }), []);

  function mudarAba(nova: Aba, cat = "") {
    setAba(nova);
    setCategoria(cat);
    mudarPrefs({ aba: nova });
    scrollTo(0, 0);
  }

  const emCupons = aba === "cupons";
  const nFiltros = (emCupons ? [loja, canal, dias !== "7"] : [loja, canal, min, max, ordem, dias !== "7", soCompat]).filter(Boolean).length;
  const contagem = emCupons ? cupons && `${cupons.length} cupo${cupons.length === 1 ? "m" : "ns"}` : ofertas && `${lista.length} ofertas`;
  const todasCats = filtros ? [{ v: "", n: filtros.categoria.reduce((a, c) => a + c.n, 0) }, ...filtros.categoria] : [];
  return (
    <>
      <header>
        <div className="wrap">
          <div className="topo">
            <h1 className="marca"><Ic n="radar" /><span className="marca-txt">Radar de Promoções</span></h1>
            <div className="busca"><Ic n="busca" />
              <input id="q" type="search" placeholder="Buscar: rtx 5060, ryzen 7, ssd 1tb, ddr5…" aria-label="Buscar ofertas"
                autoFocus value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="acoes-topo">
              <button className="btn" title="Montar um PC automaticamente com as ofertas" onClick={() => setPainel({ t: "montar" })}>
                <Ic n="montar" /><span className="rot">Montar</span>
              </button>
              <button className={`btn${alertas.ativo ? " on" : ""}`} title="Alertas de hardware" onClick={() => setPainel({ t: "alertas" })}>
                <Ic n="sino" /><span className="rot">Alertas</span>
              </button>
              <button className="btn" title="Canais do Telegram" onClick={() => setPainel({ t: "canais" })}>
                <Ic n="antena" /><span className="rot">Canais</span>
              </button>
              <button className="btn" id="btnpc" title="Meu PC" onClick={() => setGaveta(true)}>
                <Ic n="pc" /><span className="rot">Meu PC</span><span className="q t-pop" key={pc.length}>{pc.length}</span>
              </button>
              {usuario?.admin && (
                <Link className="btn" href="/admin" title="Painel de admin: contas e uso dos planos grátis">
                  <Ic n="escudo" /><span className="rot">Admin</span>
                </Link>
              )}
              {usuario ? (
                <button className="btn ico" title={`Sair (${usuario.nome} · ${usuario.email})`} aria-label="Sair" onClick={onSair}><Ic n="sair" /></button>
              ) : (
                <button className="btn" title="Entrar ou criar conta" onClick={() => setPainel({ t: "login" })}>
                  <Ic n="entrar" /><span className="rot">Entrar</span>
                </button>
              )}
            </div>
          </div>
          <div className="abas" role="tablist">
            <button className={`aba${aba === "hardware" ? " on" : ""}`} role="tab" aria-selected={aba === "hardware"} onClick={() => mudarAba("hardware")}>
              Hardware {aba === "hardware" && novos > 0 && <span className="q">{novos}</span>}
            </button>
            <button className={`aba${aba === "tudo" ? " on" : ""}`} role="tab" aria-selected={aba === "tudo"} onClick={() => mudarAba("tudo")}>
              Todas as ofertas
            </button>
            <button className={`aba${emCupons ? " on" : ""}`} role="tab" aria-selected={emCupons} onClick={() => mudarAba("cupons")}>
              <Ic n="cupom" />Cupons
            </button>
            <span id="info" aria-live="polite">
              {contagem}
              {novos > 0 && ` · ${novos} novas desde sua última visita`}
              {filtros?.ultima_oferta && ` · última coletada ${quando(filtros.ultima_oferta)}`}
            </span>
          </div>
        </div>
        <div style={{ borderTop: "1px solid var(--line)" }}>
          <div className="wrap">
            {aba === "tudo" && (
              <div className="chips">
                {todasCats.map((c) => (
                  <button key={c.v} className={`chip${c.v === categoria ? " on" : ""}`} onClick={() => setCategoria(c.v)}>
                    {c.v || "Tudo"}<small>{c.n}</small>
                  </button>
                ))}
              </div>
            )}
            <div className="filtros-mob">
              <button className={`btn${nFiltros ? " on" : ""}`} aria-expanded={verFiltros} aria-controls="barra-filtros"
                onClick={() => setVerFiltros((v) => !v)}>
                <Ic n="filtro" />Filtros{nFiltros > 0 && <span className="q">{nFiltros}</span>}
              </button>
              <span className="sub">{contagem}{novos > 0 && ` · ${novos} novas`}</span>
            </div>
            <div className={`barra${verFiltros ? " aberta" : ""}`} id="barra-filtros">
              <select className="campo" aria-label="Loja" value={loja} onChange={(e) => setLoja(e.target.value)}>
                <option value="">Todas as lojas</option>
                {filtros?.loja.map((o) => <option key={o.v} value={o.v}>{o.v} ({o.n})</option>)}
              </select>
              <select className="campo" aria-label="Canal" value={canal} onChange={(e) => setCanal(e.target.value)}>
                <option value="">Todos os canais</option>
                {filtros?.canal.map((o) => <option key={o.v} value={o.v}>{o.v} ({o.n})</option>)}
              </select>
              <span className="sep" />
              {!emCupons && (
                <div className="faixa">
                  <input className="campo num" type="number" placeholder="R$ mín" min={0} aria-label="Preço mínimo" value={min} onChange={(e) => setMin(e.target.value)} />
                  <span>–</span>
                  <input className="campo num" type="number" placeholder="R$ máx" min={0} aria-label="Preço máximo" value={max} onChange={(e) => setMax(e.target.value)} />
                </div>
              )}
              <select className="campo" aria-label="Período" value={dias} onChange={(e) => setDias(e.target.value)}>
                <option value="1">Últimas 24h</option><option value="3">Últimos 3 dias</option>
                <option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="">Últimos 60 dias</option>
              </select>
              {!emCupons && <>
                <select className="campo" aria-label="Ordenar" value={ordem} onChange={(e) => setOrdem(e.target.value)}>
                  <option value="">Mais recentes</option><option value="preco">Menor preço</option><option value="desconto">Maior desconto</option>
                </select>
                <label className="chk" id="socompat-l" title="Esconde peças que não encaixam com o que está no Meu PC">
                  <input type="checkbox" checked={soCompat} onChange={(e) => setSoCompat(e.target.checked)} /> Só compatíveis com Meu PC
                </label>
              </>}
            </div>
          </div>
        </div>
      </header>

      <main className="wrap">
        {emCupons ? (
          !cupons ? <p className="nota"><Shimmer texto="Carregando cupons…" /></p>
            : !cupons.length ? <div id="vazio">Nenhum cupom encontrado com esses filtros.<br />Tente ampliar o período.</div>
              : <CuponsLista cupons={cupons} onAbrir={abrirProduto} />
        ) : !ofertas ? <p className="nota"><Shimmer texto="Carregando ofertas…" /></p>
          : !lista.length ? (
            <div id="vazio">Nenhuma oferta encontrada com esses filtros.<br />Tente ampliar o período ou adicione mais canais em <b>Canais</b>.</div>
          ) : aba === "hardware" ? hw.map((cat) => {
            const itens = lista.filter((o) => o.categoria === cat);
            if (!itens.length) return null;
            const nNovos = itens.filter(ehNovo).length;
            return (
              <section key={cat} className="secao">
                <div className="secao-topo">
                  <h2>{cat}</h2>
                  <span className="meta">
                    {itens.length} oferta{itens.length > 1 ? "s" : ""} · a partir de {brl(Math.min(...itens.map((o) => o.preco)))}
                    {nNovos > 0 && <> · <b>{nNovos} nova{nNovos > 1 ? "s" : ""}</b></>}
                  </span>
                  <button className="ver t-learn" onClick={() => mudarAba("tudo", cat)}>
                    Ver todas
                    <span className="t-learn-chevron" aria-hidden="true">
                      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <path className="t-learn-arm t-learn-arm-top" d="M6 4L10 8" />
                        <path className="t-learn-arm t-learn-arm-bot" d="M10 8L6 12" />
                      </svg>
                    </span>
                  </button>
                </div>
                <div className="linha">
                  {itens.slice(0, 12).map((o, i) => (
                    <Cartao key={`${o.canal}/${o.msg_id}`} ordem={i} o={o} novo={ehNovo(o)} onAbrir={abrirProduto} onAddPc={addPc} />
                  ))}
                </div>
              </section>
            );
          }) : (
            <div className="grade">
              {lista.map((o, i) => (
                <Cartao key={`${o.canal}/${o.msg_id}`} ordem={i} o={o} novo={ehNovo(o)} comCategoria onAbrir={abrirProduto} onAddPc={addPc} />
              ))}
            </div>
          )}
      </main>

      {painel && (
        <Painel tipo="modal" onFechar={fechar} largo={painel.t === "canais" || painel.t === "produto"} estreito={painel.t === "login"}>
          {painel.t === "login" && (
            <Login modal={{ motivo: painel.motivo, onFechar: fechar }} onEntrou={() => onEntrou(painel.depois ?? null)} />
          )}
          {painel.t === "produto" && <ProdutoModal key={`${painel.o.canal}/${painel.o.msg_id}`} o={painel.o} pc={pc} onAddPc={addPc} onFechar={fechar} />}
          {painel.t === "alertas" && (
            <AlertasPainel hw={hw} alertas={alertas} logado={logado} exemplo={lista.find((o) => hw.includes(o.categoria))} onFechar={fechar}
              onSalvar={(a) => {
                setAlertas(a);
                salvar({ alertas: a });
              }} />
          )}
          {painel.t === "montar" && (
            <MontadorPainel inicial={prefs.montador} onPrefs={(f) => mudarPrefs({ montador: f })} onFechar={fechar}
              onUsar={(itens) => {
                mudarPc(itens.map(itemPC));
                setPainel(null);
                setGaveta(true);
              }} />
          )}
          {painel.t === "canais" && (
            <CanaisPainel onFechar={fechar} logado={logado}
              onPedirLogin={() => setPainel({ t: "login", motivo: "Entre ou crie uma conta para adicionar canais. As ofertas continuam abertas para todo mundo.", depois: "canais" })}
              onMudou={() => {
              carregarFiltros().catch(() => {});
              setRecarga((n) => n + 1);
            }} />
          )}
        </Painel>
      )}
      {gaveta && (
        <Painel tipo="gaveta" onFechar={fechar}>
          <MeuPC pc={pc} logado={logado} onMudar={mudarPc} prefsTroca={prefs.troca} onPrefsTroca={(t) => mudarPrefs({ troca: t })} onFechar={fechar} />
        </Painel>
      )}
    </>
  );
}
