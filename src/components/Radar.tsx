"use client";
import Link from "next/link";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";
import {
  Pagination, PaginationContent, PaginationEllipsis, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious,
} from "@/components/ui/pagination";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Usuario } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { alertasPadrao, notificar, passaFiltro } from "./alertas";
import { Cartao } from "./Cartao";
import { Ic } from "./Icones";
import { CuponsLista, type CupomTela } from "./Cupons";
import { Carregando, marcarPaginaPronta, Quando, suspenderEntrada, useEntrada } from "./Pecas";
import {
  api, brl, COOKIE_ABA, HW_PADRAO, itemPC, paginasVisiveis, paraCompat, paramsOfertas,
  type Alertas, type Filtros, type Inicial, type ItemPC, type Oferta, type Prefs, type RespostaOfertas,
} from "./util";

// Painéis só são baixados quando alguém abre um (o modal, a gaveta e o conteúdo deles ficam fora da carga da página),
// ou em segundo plano depois que a página abriu. Um carregador por painel: o mesmo import() serve aos dois casos,
// e o navegador baixa cada arquivo uma vez só.
const CARREGAR = {
  Painel: () => import("./Painel"),
  Login: () => import("./Login"),
  ProdutoModal: () => import("./ProdutoModal"),
  AlertasPainel: () => import("./AlertasPainel"),
  MontadorPainel: () => import("./MontadorPainel"),
  CanaisPainel: () => import("./CanaisPainel"),
  MeuPC: () => import("./MeuPC"),
};
const Painel = lazy(() => CARREGAR.Painel().then((m) => ({ default: m.Painel })));
const Login = lazy(() => CARREGAR.Login().then((m) => ({ default: m.Login })));
const ProdutoModal = lazy(() => CARREGAR.ProdutoModal().then((m) => ({ default: m.ProdutoModal })));
const AlertasPainel = lazy(() => CARREGAR.AlertasPainel().then((m) => ({ default: m.AlertasPainel })));
const MontadorPainel = lazy(() => CARREGAR.MontadorPainel().then((m) => ({ default: m.MontadorPainel })));
const CanaisPainel = lazy(() => CARREGAR.CanaisPainel().then((m) => ({ default: m.CanaisPainel })));
const MeuPC = lazy(() => CARREGAR.MeuPC().then((m) => ({ default: m.MeuPC })));

interface Dados {
  meu_pc: ItemPC[];
  alertas: Alertas | null;
  prefs: Prefs;
  ultima_visita: string | null;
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

/** Entrada: abre o site com a sessão e a primeira tela que o servidor já montou, logado ou como visitante. */
export function Radar({ inicial }: { inicial: Inicial }) {
  const [usuario, setUsuario] = useState<Usuario | null | undefined>(inicial.usuario);
  // o que o servidor buscou só vale para quem estava na sessão ao abrir a página; ao entrar ou sair, busca de novo
  const [doServidor, setDoServidor] = useState<Inicial | null>(inicial);
  const [reabrir, setReabrir] = useState<Reabrir>(null); // painel que estava aberto quando pediu o login
  const conferir = useCallback(() => {
    setDoServidor(null);
    api<{ usuario: Usuario | null }>("/api/auth/eu").then((r) => setUsuario(r.usuario)).catch(() => setUsuario(null));
  }, []);
  useEffect(() => {
    contarVisita();
    const sair = () => {
      setDoServidor(null);
      setUsuario(null);
    };
    window.addEventListener("radar:sair", sair);
    return () => window.removeEventListener("radar:sair", sair);
  }, []);

  return (
    <>
      {usuario === undefined ? <Carregando tela />
        : <ComDados key={usuario?.id ?? "visitante"} usuario={usuario} inicial={doServidor} reabrir={reabrir}
          onEntrou={(r) => {
            setReabrir(r);
            conferir();
          }}
          onSair={async () => {
            await api("/api/auth/sair", { method: "POST" }).catch(() => {});
            setDoServidor(null);
            setReabrir(null);
            setUsuario(null);
          }} />}
    </>
  );
}

interface PropsDados {
  usuario: Usuario | null;
  inicial: Inicial | null;
  reabrir: Reabrir;
  onEntrou: (reabrir: Reabrir) => void;
  onSair: () => void;
}

function ComDados({ usuario, inicial, ...resto }: PropsDados) {
  // Conta: os dados vêm do servidor (no HTML) ou da API, depois de entrar. Visitante: a tela abre com o padrão,
  // igual à que o servidor desenhou, e o Site aplica o que está neste navegador logo depois (ver aplicar).
  const [dados, setDados] = useState<Dados | null>(() => (usuario ? inicial?.dados ?? null : VAZIO));
  useEffect(() => {
    if (!usuario || dados) return;
    api<Dados>("/api/usuario").then(levarParaConta).then(setDados).catch(() => {});
  }, [usuario, dados]);
  if (!dados) return <Carregando tela />;
  return <Site usuario={usuario} dados={dados} inicial={inicial} {...resto} />;
}

/** Resposta do /api/ofertas: resumo por categoria (Hardware), uma página com o total (Todas) ou a lista. */
function separar(r: RespostaOfertas | undefined) {
  if (Array.isArray(r)) return { ofertas: r, total: null, resumo: null };
  if (!Array.isArray(r?.ofertas)) return null;
  if ("resumo" in r) return { ofertas: r.ofertas, total: null, resumo: r.resumo };
  return { ofertas: r.ofertas, total: { total: r.total, paginas: r.paginas }, resumo: null };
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

function Site({ usuario, dados, inicial, reabrir, onEntrou, onSair }: PropsDados & { dados: Dados }) {
  const salvar = usuario ? salvarConta : salvarLocal;
  // "novo" = chegou depois da sua última visita
  const [visitaAnterior, setVisitaAnterior] = useState(dados.ultima_visita);
  const [pc, setPc] = useState<ItemPC[]>(dados.meu_pc ?? []);
  const [prefs, setPrefs] = useState<Prefs>(dados.prefs ?? {});
  const [filtros, setFiltros] = useState<Filtros | null>(inicial?.filtros ?? null);
  const hw = filtros?.hardware ?? HW_PADRAO;
  const [alertas, setAlertas] = useState<Alertas>(dados.alertas ?? alertasPadrao(HW_PADRAO));

  const [aba, setAba] = useState<Aba>(usuario ? prefs.aba ?? "hardware" : inicial?.aba ?? "hardware");
  const [categoria, setCategoria] = useState("");
  const [q, setQ] = useState("");
  const [loja, setLoja] = useState("");
  const [canal, setCanal] = useState("");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [dias, setDias] = useState("7");
  const [ordem, setOrdem] = useState("");
  const [soCompat, setSoCompat] = useState(false);
  // a primeira lista pode já ter vindo pronta do servidor (e a busca que a gerou, para não repetir)
  const primeira = useRef(inicial?.ofertas ?? null);
  const [ofertas, setOfertas] = useState<Oferta[] | null>(() => separar(inicial?.ofertas?.r)?.ofertas ?? null);
  const [total, setTotal] = useState(() => separar(inicial?.ofertas?.r)?.total ?? null); // só na aba "Todas"
  const [resumo, setResumo] = useState(() => separar(inicial?.ofertas?.r)?.resumo ?? null); // só na aba Hardware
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
  // cada painel só fecha a si mesmo: a gaveta termina de sair depois que outro modal já pode ter aberto
  const fecharModal = useCallback(() => setPainel(null), []);
  const fecharGaveta = useCallback(() => setGaveta(false), []);

  // A tela abre igual à que o servidor desenhou; depois de montada, entra o que só o navegador sabe:
  // os dados do visitante (localStorage) ou, na conta, o que ele tinha montado como visitante antes de entrar.
  const aplicar = useCallback((d: Dados) => {
    setPc(d.meu_pc ?? []);
    prefsRef.current = d.prefs ?? {};
    setPrefs(d.prefs ?? {});
    setAlertas(d.alertas ?? alertasPadrao(HW_PADRAO));
    setVisitaAnterior(d.ultima_visita);
    if (d.prefs?.aba) setAba(d.prefs.aba);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- o localStorage só existe depois de montar (o HTML veio sem ele)
    if (!usuario) aplicar(lerLocal());
    else if (inicial?.dados) levarParaConta(dados).then((d) => d !== dados && aplicar(d)).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- só ao abrir
  // ---------------------------------------------------------- filtros (categorias, lojas, canais)
  const carregarFiltros = useCallback(() => api<Filtros>("/api/filtros").then(setFiltros), []);
  const filtrosProntos = useRef(!!inicial?.filtros);
  useEffect(() => {
    if (!filtrosProntos.current) api<Filtros>("/api/filtros").then(setFiltros).catch(() => {});
    const t = setInterval(() => {
      carregarFiltros().catch(() => {});
      setRecarga((n) => n + 1);
    }, 5 * 60_000);
    return () => clearInterval(t);
  }, [carregarFiltros]);

  // ---------------------------------------------------------- busca
  const qA = useAtrasado(q), minA = useAtrasado(min), maxA = useAtrasado(max);
  const chaveFiltros = JSON.stringify([categoria, qA, loja, canal, minA, maxA, dias, ordem, soCompat]);
  const [paginaDe, setPaginaDe] = useState({ chave: "", n: 1 });
  // filtro mudou: volta para a página 1 (e esquece a antiga, para não reaparecer se o filtro voltar)
  if (paginaDe.chave !== chaveFiltros) setPaginaDe({ chave: chaveFiltros, n: 1 });
  const pagina = paginaDe.chave === chaveFiltros ? paginaDe.n : 1;
  function irParaPagina(n: number) {
    suspenderEntrada(); // trocar de página é como abrir outra: a lista nova aparece parada
    setPaginaDe({ chave: chaveFiltros, n });
    scrollTo(0, 0);
  }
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
    const p = paramsOfertas({ aba, categoria, q: qA, loja, canal, min: minA, max: maxA, dias, ordem, pc: pcJson, soCompat, pagina });
    // a mesma busca que o servidor já respondeu no HTML: não pede de novo (só vale uma vez, ao abrir)
    const veioPronta = primeira.current?.params === p && recarga === 0;
    primeira.current = null;
    if (veioPronta) return;
    api<RespostaOfertas>("/api/ofertas?" + p).then((r) => {
      const s = separar(r);
      if (!vivo || !s) return;
      setOfertas(s.ofertas);
      setTotal(s.total);
      setResumo(s.resumo);
    }).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [aba, categoria, qA, loja, canal, minA, maxA, dias, ordem, soCompat, pcJson, recarga, pagina]);

  // o conteúdo da página (ou da aba) já apareceu: daqui em diante, o que entra na tela é animado
  useEffect(() => {
    if (ofertas || cupons) marcarPaginaPronta();
  }, [ofertas, cupons]);

  // com a página já aberta e o navegador livre, baixa os painéis em segundo plano: o primeiro clique abre na hora
  const temConteudo = !!(ofertas || cupons);
  useEffect(() => {
    if (!temConteudo) return;
    const baixar = () => {
      for (const carregar of Object.values(CARREGAR)) carregar().catch(() => {});
    };
    const id = "requestIdleCallback" in window ? requestIdleCallback(baixar, { timeout: 4000 }) : setTimeout(baixar, 2000);
    return () => ("cancelIdleCallback" in window ? cancelIdleCallback(id as number) : clearTimeout(id as ReturnType<typeof setTimeout>));
  }, [temConteudo]);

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
  const ehNova = useCallback((data: string) => !!visitaAnterior && new Date(data) > new Date(visitaAnterior), [visitaAnterior]);
  const ehNovo = useCallback((o: Oferta) => ehNova(o.data), [ehNova]);
  // na aba Hardware só chegam as primeiras de cada categoria: as contas usam o resumo de todas
  const resumoHw = aba === "hardware" ? resumo : null;
  const lista = useMemo(() => ofertas ?? [], [ofertas]);
  const novos = aba === "cupons" ? 0
    : resumoHw ? Object.values(resumoHw).reduce((a, r) => a + r.datas.filter(ehNova).length, 0)
      : lista.filter(ehNovo).length;
  const nLista = resumoHw ? Object.values(resumoHw).reduce((a, r) => a + r.n, 0) : lista.length;
  const addPc = useCallback((o: Oferta) => mudarPc([...pc, itemPC(o)]), [pc, mudarPc]);
  const abrirProduto = useCallback((o: Oferta) => setPainel({ t: "produto", o }), []);

  function mudarAba(nova: Aba, cat = "") {
    // a aba nova aparece parada, como no carregamento; a entrada volta quando os dados dela chegam
    if (nova !== aba) suspenderEntrada();
    setAba(nova);
    setCategoria(cat);
    mudarPrefs({ aba: nova });
    document.cookie = `${COOKIE_ABA}=${nova}; path=/; max-age=31536000; samesite=lax`; // o servidor abre a próxima visita nela
    scrollTo(0, 0);
  }

  const emCupons = aba === "cupons";
  const nFiltros = (emCupons ? [loja, canal, dias !== "7"] : [loja, canal, min, max, ordem, dias !== "7", soCompat]).filter(Boolean).length;
  const contagem = emCupons ? cupons && `${cupons.length} cupo${cupons.length === 1 ? "m" : "ns"}` : ofertas && (aba === "tudo" && total ? `${total.total.toLocaleString("pt-BR")} ofertas` : `${nLista} ofertas`);
  const todasCats = filtros ? [{ v: "", n: filtros.categoria.reduce((a, c) => a + c.n, 0) }, ...filtros.categoria] : [];
  // no celular os botões do topo viram só ícone
  const soIcone = "max-md:size-8 max-md:px-0";
  return (
    <>
      <header className="border-b bg-background md:sticky md:top-0 md:z-20">
        <div className="px-4 md:px-6">
          <div className="flex flex-wrap items-center gap-2 pt-4 md:flex-nowrap md:gap-4">
            <h1 className="flex items-center gap-2 font-heading text-base font-semibold whitespace-nowrap">
              <Ic n="radar" className="size-5 text-primary dark:text-sidebar-primary" /><span className="max-sm:sr-only">Radar Promo</span>
            </h1>
            <div className="relative order-3 min-w-0 basis-full md:order-none md:flex-1 md:basis-auto">
              <Ic n="busca" className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground" />
              <Input type="search" placeholder="Buscar: rtx 5060, ryzen 7, ssd 1tb, ddr5…" aria-label="Buscar ofertas"
                autoFocus value={q} onChange={(e) => setQ(e.target.value)} className="pl-8" />
            </div>
            <div className="ml-auto flex gap-2 [&_.rot]:max-md:sr-only">
              <Button variant="outline" className={soIcone} title="Montar um PC automaticamente com as ofertas" onClick={() => setPainel({ t: "montar" })}>
                <Ic n="montar" /><span className="rot">Montar</span>
              </Button>
              <Button variant={alertas.ativo ? "default" : "outline"} className={soIcone} title="Alertas de hardware" onClick={() => setPainel({ t: "alertas" })}>
                <Ic n="sino" /><span className="rot">Alertas</span>
              </Button>
              <Button variant="outline" className={soIcone} title="Canais do Telegram" onClick={() => setPainel({ t: "canais" })}>
                <Ic n="antena" /><span className="rot">Canais</span>
              </Button>
              <Button variant="outline" title="Meu PC" onClick={() => setGaveta(true)}>
                <Ic n="pc" /><span className="rot">Meu PC</span><Contador key={pc.length} n={pc.length} />
              </Button>
              {usuario?.admin && (
                <Link className={cn(buttonVariants({ variant: "outline" }), soIcone, "no-underline")} href="/admin"
                  title="Painel de admin: contas e uso dos planos grátis">
                  <Ic n="escudo" /><span className="rot">Admin</span>
                </Link>
              )}
              {usuario ? (
                <Button variant="outline" size="icon" title={`Sair (${usuario.nome} · ${usuario.email})`} aria-label="Sair" onClick={onSair}>
                  <Ic n="sair" />
                </Button>
              ) : (
                <Button variant="outline" className={soIcone} title="Entrar ou criar conta" onClick={() => setPainel({ t: "login" })}>
                  <Ic n="entrar" /><span className="rot">Entrar</span>
                </Button>
              )}
            </div>
          </div>
          <div className="mt-2 flex items-end gap-2">
            <Tabs value={aba} onValueChange={(v) => mudarAba(v as Aba)}>
              <TabsList variant="line">
                {([["hardware", "Hardware"], ["tudo", "Todas as ofertas"], ["cupons", "Cupons"]] as const).map(([v, rotulo]) => (
                  <TabsTrigger key={v} value={v}>
                    {v === "cupons" && <Ic n="cupom" />}{rotulo}
                    {v === "hardware" && aba === "hardware" && novos > 0 && <Contador n={novos} />}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <span className="ml-auto pb-2 text-xs text-muted-foreground max-md:hidden" aria-live="polite">
              {contagem}
              {novos > 0 && ` · ${novos} novas desde sua última visita`}
              {filtros?.ultima_oferta && <> · última coletada <Quando iso={filtros.ultima_oferta} /></>}
            </span>
          </div>
        </div>
        <div className="border-t">
          <div className="px-4 md:px-6">
            {aba === "tudo" && (
              <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pt-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
                {todasCats.map((c) => (
                  <Button key={c.v} variant={c.v === categoria ? "default" : "outline"} size="sm" className="shrink-0 rounded-full" onClick={() => setCategoria(c.v)}>
                    {c.v || "Tudo"}<span className="opacity-70">{c.n}</span>
                  </Button>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2 py-4 md:hidden">
              <Button variant={nFiltros > 0 ? "default" : "outline"} aria-expanded={verFiltros} aria-controls="barra-filtros"
                onClick={() => setVerFiltros((v) => !v)}>
                <Ic n="filtro" />Filtros{nFiltros > 0 && <Contador n={nFiltros} />}
              </Button>
              <span className="ml-auto text-right text-xs text-muted-foreground">{contagem}{novos > 0 && ` · ${novos} novas`}</span>
            </div>
            <div id="barra-filtros"
              className={cn("grid grid-cols-2 gap-2 pb-4 md:flex md:flex-wrap md:items-center md:py-4", !verFiltros && "max-md:hidden")}>
              <NativeSelect className="max-md:w-full" aria-label="Loja" value={loja} onChange={(e) => setLoja(e.target.value)}>
                <NativeSelectOption value="">Todas as lojas</NativeSelectOption>
                {filtros?.loja.map((o) => <NativeSelectOption key={o.v} value={o.v}>{o.v} ({o.n})</NativeSelectOption>)}
              </NativeSelect>
              <NativeSelect className="max-md:w-full" aria-label="Canal" value={canal} onChange={(e) => setCanal(e.target.value)}>
                <NativeSelectOption value="">Todos os canais</NativeSelectOption>
                {filtros?.canal.map((o) => <NativeSelectOption key={o.v} value={o.v}>{o.v} ({o.n})</NativeSelectOption>)}
              </NativeSelect>
              <Separator orientation="vertical" className="mx-1 h-5 max-md:hidden" />
              {!emCupons && (
                <div className="col-span-2 flex items-center gap-2 text-muted-foreground">
                  <Input className="tabular-nums max-md:flex-1 md:w-24" type="number" placeholder="R$ mín" min={0} aria-label="Preço mínimo"
                    value={min} onChange={(e) => setMin(e.target.value)} />
                  <span>–</span>
                  <Input className="tabular-nums max-md:flex-1 md:w-24" type="number" placeholder="R$ máx" min={0} aria-label="Preço máximo"
                    value={max} onChange={(e) => setMax(e.target.value)} />
                </div>
              )}
              <NativeSelect className="max-md:w-full" aria-label="Período" value={dias} onChange={(e) => setDias(e.target.value)}>
                <NativeSelectOption value="1">Últimas 24h</NativeSelectOption><NativeSelectOption value="3">Últimos 3 dias</NativeSelectOption>
                <NativeSelectOption value="7">Últimos 7 dias</NativeSelectOption><NativeSelectOption value="30">Últimos 30 dias</NativeSelectOption>
                <NativeSelectOption value="">Últimos 60 dias</NativeSelectOption>
              </NativeSelect>
              {!emCupons && <>
                <NativeSelect className="max-md:w-full" aria-label="Ordenar" value={ordem} onChange={(e) => setOrdem(e.target.value)}>
                  <NativeSelectOption value="">Mais recentes</NativeSelectOption><NativeSelectOption value="preco">Menor preço</NativeSelectOption>
                  <NativeSelectOption value="desconto">Maior desconto</NativeSelectOption>
                </NativeSelect>
                <Label className="col-span-2 py-2 md:ml-auto md:py-0" title="Esconde peças que não encaixam com o que está no Meu PC">
                  <Checkbox checked={soCompat} onCheckedChange={setSoCompat} /> Só compatíveis com Meu PC
                </Label>
              </>}
            </div>
          </div>
        </div>
      </header>

      <main className="px-4 pt-6 pb-20 md:px-6">
        {emCupons ? (
          !cupons ? <Carregando texto="Carregando cupons…" />
            : !cupons.length ? <Vazio>Nenhum cupom encontrado com esses filtros.<br />Tente ampliar o período.</Vazio>
              : <CuponsLista cupons={cupons} onAbrir={abrirProduto} />
        ) : !ofertas ? <Carregando texto="Carregando ofertas…" />
          : !lista.length ? (
            <Vazio>Nenhuma oferta encontrada com esses filtros.<br />Tente ampliar o período ou adicione mais canais em <b>Canais</b>.</Vazio>
          ) : aba === "hardware" ? hw.map((cat) => {
            const itens = lista.filter((o) => o.categoria === cat);
            if (!itens.length) return null;
            const r = resumoHw?.[cat];
            const n = r?.n ?? itens.length;
            const nNovos = r ? r.datas.filter(ehNova).length : itens.filter(ehNovo).length;
            return (
              <SecaoHw key={cat}>
                <div className="mb-4 flex flex-wrap items-baseline gap-x-2 gap-y-1 md:flex-nowrap">
                  <h2 className="font-heading text-lg font-semibold whitespace-nowrap">{cat}</h2>
                  <span className="order-3 basis-full text-sm text-muted-foreground md:order-none md:basis-auto">
                    {n} oferta{n > 1 ? "s" : ""} · a partir de {brl(r?.min ?? Math.min(...itens.map((o) => o.preco)))}
                    {nNovos > 0 && <> · <b className="font-medium text-foreground">{nNovos} nova{nNovos > 1 ? "s" : ""}</b></>}
                  </span>
                  <Button variant="link" className="t-learn ml-auto px-0 dark:text-sidebar-primary" onClick={() => mudarAba("tudo", cat)}>
                    Ver todas
                    <span className="t-learn-chevron" aria-hidden="true">
                      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <path className="t-learn-arm t-learn-arm-top" d="M6 4L10 8" />
                        <path className="t-learn-arm t-learn-arm-bot" d="M10 8L6 12" />
                      </svg>
                    </span>
                  </Button>
                </div>
                <div className="grid snap-x snap-proximity auto-cols-[100%] grid-flow-col gap-4 overflow-x-auto px-px pt-1 pb-4 [scrollbar-width:thin] max-md:snap-mandatory max-md:[&>*]:snap-always md:auto-cols-[16rem]">
                  {itens.slice(0, 12).map((o, i) => (
                    <Cartao key={`${o.canal}/${o.msg_id}`} ordem={i} o={o} novo={ehNovo(o)} onAbrir={abrirProduto} onAddPc={addPc} />
                  ))}
                </div>
              </SecaoHw>
            );
          }) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
              {lista.map((o, i) => (
                <Cartao key={`${o.canal}/${o.msg_id}`} ordem={i} o={o} novo={ehNovo(o)} comCategoria onAbrir={abrirProduto} onAddPc={addPc} />
              ))}
            </div>
          )}
        {aba === "tudo" && total && total.paginas > 1 && !!ofertas?.length && (
          <Paginas atual={Math.min(pagina, total.paginas)} total={total.paginas} onIr={irParaPagina} />
        )}
      </main>

      {/* o painel só aparece quando o código dele e o do conteúdo chegaram (sem modal vazio piscando) */}
      {painel && (
        <Suspense fallback={null}>
        <Painel key={painel.t === "produto" ? `p/${painel.o.canal}/${painel.o.msg_id}` : painel.t} tipo="modal" onFechar={fecharModal}
          largura={painel.t === "canais" || painel.t === "produto" ? "largo" : painel.t === "login" ? "estreito" : "normal"}>
          {painel.t === "login" && (
            <Login modal={{ motivo: painel.motivo }} onEntrou={() => onEntrou(painel.depois ?? null)} />
          )}
          {painel.t === "produto" && <ProdutoModal o={painel.o} pc={pc} onAddPc={addPc} />}
          {painel.t === "alertas" && (
            <AlertasPainel hw={hw} alertas={alertas} logado={logado} exemplo={lista.find((o) => hw.includes(o.categoria))}
              onSalvar={(a) => {
                setAlertas(a);
                salvar({ alertas: a });
              }} />
          )}
          {painel.t === "montar" && (
            <MontadorPainel inicial={prefs.montador} onPrefs={(f) => mudarPrefs({ montador: f })}
              onUsar={(itens) => {
                mudarPc(itens.map(itemPC));
                setPainel(null);
                setGaveta(true);
              }} />
          )}
          {painel.t === "canais" && (
            <CanaisPainel logado={logado}
              onPedirLogin={() => setPainel({ t: "login", motivo: "Entre ou crie uma conta para adicionar canais. As ofertas continuam abertas para todo mundo.", depois: "canais" })}
              onMudou={() => {
                carregarFiltros().catch(() => {});
                setRecarga((n) => n + 1);
              }} />
          )}
        </Painel>
        </Suspense>
      )}
      {gaveta && (
        <Suspense fallback={null}>
        <Painel tipo="gaveta" onFechar={fecharGaveta}>
          <MeuPC pc={pc} logado={logado} onMudar={mudarPc} prefsTroca={prefs.troca} onPrefsTroca={(t) => mudarPrefs({ troca: t })} />
        </Painel>
        </Suspense>
      )}
    </>
  );
}

/** Número dentro de um botão ou aba (peças no Meu PC, ofertas novas, filtros ligados). */
function Contador({ n }: { n: number }) {
  const animar = useEntrada();
  return <Badge variant="secondary" className={cn(animar && "t-pop", "tabular-nums")}>{n}</Badge>;
}

/** Navegação entre as páginas da aba "Todas as ofertas". */
function Paginas({ atual, total, onIr }: { atual: number; total: number; onIr: (n: number) => void }) {
  // links de verdade (abrem em outra aba com o botão do meio); o clique normal só troca a página aqui
  const ir = (n: number) => (e: React.MouseEvent) => {
    e.preventDefault();
    if (n >= 1 && n <= total && n !== atual) onIr(n);
  };
  return (
    <Pagination className="mt-8">
      <PaginationContent>
        <PaginationItem>
          <PaginationPrevious href={`?pagina=${atual - 1}`} text="Anterior" aria-label="Página anterior" onClick={ir(atual - 1)}
            aria-disabled={atual === 1} className={cn(atual === 1 && "pointer-events-none opacity-50")} />
        </PaginationItem>
        {paginasVisiveis(atual, total).map((n, i) => (
          <PaginationItem key={n === "…" ? `r${i}` : n}>
            {n === "…" ? <PaginationEllipsis /> : (
              <PaginationLink href={`?pagina=${n}`} isActive={n === atual} aria-label={`Página ${n}`} onClick={ir(n)}>{n}</PaginationLink>
            )}
          </PaginationItem>
        ))}
        <PaginationItem>
          <PaginationNext href={`?pagina=${atual + 1}`} text="Próxima" aria-label="Próxima página" onClick={ir(atual + 1)}
            aria-disabled={atual === total} className={cn(atual === total && "pointer-events-none opacity-50")} />
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );
}

/** Bloco de uma categoria na aba Hardware. */
function SecaoHw({ children }: { children: ReactNode }) {
  const animar = useEntrada();
  return <section className={cn("mb-8", animar && "t-surgir")}>{children}</section>;
}

function Vazio({ children }: { children: ReactNode }) {
  return <div className="py-20 text-center text-sm text-muted-foreground">{children}</div>;
}
