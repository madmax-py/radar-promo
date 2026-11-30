"use client";
/** Pedaços de interface reaproveitados nos cards, no Meu PC, no montador e na troca de peça. */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Ic } from "./Icones";
import { brl, DICA_EST, type Nivel, type Resultado } from "./util";

/** Troca o conteúdo do botão por um instante (copiado, adicionado). */
export function useConfirmacao(ms = 1200) {
  const [ativo, setAtivo] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(t.current), []);
  return [ativo, () => {
    setAtivo(true);
    clearTimeout(t.current);
    t.current = setTimeout(() => setAtivo(false), ms);
  }] as const;
}

export function CupomBtn({ cupom, dica = "Copiar cupom" }: { cupom: string; dica?: string }) {
  const [estado, setEstado] = useState<"" | "ok" | "falhou">("");
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(t.current), []);
  const copiar = () => {
    const fim = (e: "ok" | "falhou") => {
      setEstado(e);
      clearTimeout(t.current);
      t.current = setTimeout(() => setEstado(""), 1200);
    };
    (navigator.clipboard ? navigator.clipboard.writeText(cupom) : Promise.reject()).then(() => fim("ok"), () => fim("falhou"));
  };
  return (
    <button className="cupom" title={dica} onClick={copiar}>
      {estado === "ok" ? <><Ic n="ok" />Copiado</> : estado === "falhou" ? <>Copie: {cupom}</> : <><Ic n="cupom" />{cupom}</>}
    </button>
  );
}

const COMPAT = {
  erro: ["c-erro", "erro", "Não encaixa no seu PC", "Não encaixa"],
  aviso: ["c-aviso", "aviso", "Confira compatibilidade", "Confira"],
  ok: ["c-ok", "ok", "Compatível", "Compatível"],
} as const;

export function CompatTag({ n, curto }: { n?: "erro" | "aviso" | "ok" | null; curto?: boolean }) {
  if (!n) return null;
  const [cls, icone, longo, breve] = COMPAT[n];
  return <span className={`tag ${cls}`}><Ic n={icone} />{curto ? breve : longo}</span>;
}

export function Miniatura({ imagem }: { imagem: string | null }) {
  return imagem
    ? <div className="mini" style={{ backgroundImage: `url("${imagem}")` }} />
    : <div className="mini vazio"><Ic n="caixa" /></div>;
}

/** "≈ R$ 1.282 no cartão em 10x" */
export function ParcTxt({ o }: { o: { preco_parcelado: number | null; parcelado_estimado: boolean; parcelas: number | null } }) {
  if (o.preco_parcelado == null) return null;
  return (
    <span title={o.parcelado_estimado ? DICA_EST : undefined}>
      {o.parcelado_estimado ? "≈ " : ""}{brl(o.preco_parcelado)} no cartão{o.parcelas ? ` em ${o.parcelas}x` : ""}
    </span>
  );
}

const ICO_NIVEL: Record<Nivel, "erro" | "aviso" | "info" | "ok"> = { erro: "erro", aviso: "aviso", info: "info", ok: "ok" };

export function MsgsCompat({ lista }: { lista: Resultado[] }) {
  return <>{lista.map((c, i) => <div key={i} className={`cmsg ${c.nivel}`}><Ic n={ICO_NIVEL[c.nivel]} /><span>{c.msg}</span></div>)}</>;
}

export function Specs({ specs }: { specs?: string[] }) {
  if (!specs?.length) return null;
  return <div className="specs">{specs.map((s) => <span key={s} className="spec">{s}</span>)}</div>;
}

export function LinkCanal({ o }: { o: { link: string | null; link_direto?: string | null } }) {
  if (!o.link_direto || o.link_direto === o.link || !o.link) return null;
  return <> · <a href={o.link} target="_blank" rel="noopener noreferrer" title="Link original do post (afiliado)">link do canal</a></>;
}

/** Fecha o painel em volta (com a animação de saída); fora de um painel, usa o onClick. */
const FecharPainelCtx = createContext<(() => void) | null>(null);

export function Fechar({ onClick }: { onClick: () => void }) {
  const fecharPainel = useContext(FecharPainelCtx);
  return <button className="btn ico fechar" aria-label="Fechar" onClick={fecharPainel ?? onClick}><Ic n="x" /></button>;
}

/** Texto de "carregando" com um brilho passando (transitions.dev: shimmer text). */
export function Shimmer({ texto }: { texto: string }) {
  return <span className="t-shimmer" data-text={texto}>{texto}</span>;
}

/** Lê uma duração do CSS em ms. O navegador pode devolver "350ms" ou ".35s". */
function msCss(nome: string, padrao: number) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(nome).trim();
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return padrao;
  return v.endsWith("ms") ? n : v.endsWith("s") ? n * 1000 : n;
}

/**
 * Modal centralizado (cresce do centro) ou gaveta lateral (desliza da direita), com fundo escuro.
 * Esc, clique fora e o botão Fechar tocam a animação de saída antes de desmontar.
 */
export function Painel({ tipo, onFechar, children, largo, estreito }: {
  tipo: "modal" | "gaveta"; onFechar: () => void; children: ReactNode; largo?: boolean; estreito?: boolean;
}) {
  const [fase, setFase] = useState<"entrando" | "aberto" | "fechando">("entrando");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    // dois quadros: o navegador pinta o estado inicial antes de começar a transição.
    // Em aba escondida o requestAnimationFrame pausa; o setTimeout garante que o painel abre mesmo assim.
    const abrir = () => setFase((f) => (f === "entrando" ? "aberto" : f));
    let r2 = 0;
    const r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(abrir);
    });
    const reserva = setTimeout(abrir, 60);
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
      clearTimeout(reserva);
      clearTimeout(timer.current);
    };
  }, []);

  const fechando = useRef(false);
  const fechar = useCallback(() => {
    if (fechando.current) return;
    fechando.current = true;
    setFase("fechando");
    const ms = tipo === "modal" ? msCss("--modal-close-dur", 150) : msCss("--panel-close-dur", 350);
    const reduzido = matchMedia("(prefers-reduced-motion: reduce)").matches;
    timer.current = setTimeout(onFechar, reduzido ? 0 : ms);
  }, [tipo, onFechar]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && fechar();
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [fechar]);

  const aberto = fase === "aberto";
  const classe = tipo === "modal"
    ? `t-modal${aberto ? " is-open" : fase === "fechando" ? " is-closing" : ""}`
    : "t-gaveta";
  return (
    <FecharPainelCtx.Provider value={fechar}>
      <div className="fundo t-fundo" data-open={aberto} onClick={fechar} />
      <div className={`painel ${tipo}${largo ? " largo" : estreito ? " estreito" : ""} ${classe}`} data-open={tipo === "gaveta" ? aberto : undefined}
        role="dialog" aria-modal="true">
        {children}
      </div>
    </FecharPainelCtx.Provider>
  );
}
