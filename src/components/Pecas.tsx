"use client";
/** Pedaços de interface reaproveitados nos cards, no Meu PC, no montador e na troca de peça. */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Ic, type NomeIcone } from "./Icones";
import { brl, DICA_EST, quando, type Nivel, type Resultado } from "./util";

// ---------------------------------------------------------- entrada animada, menos no carregamento da página
let paginaPronta = false;

/** Chamado depois que o primeiro conteúdo da página aparece: daí em diante, o que entra na tela é animado. */
export function marcarPaginaPronta() {
  paginaPronta = true;
}

/** Trocar de aba conta como abrir outra página: o que aparece até os dados da aba chegarem fica parado. */
export function suspenderEntrada() {
  paginaPronta = false;
}

/**
 * true se o componente apareceu depois do carregamento da página (filtro, aba, recarga…), e então
 * pode tocar a animação de entrada. O que já vem no carregamento aparece parado.
 */
export function useEntrada() {
  const [animar] = useState(() => paginaPronta);
  return animar;
}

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

export function CupomBtn({ cupom, dica = "Copiar cupom", grande }: { cupom: string; dica?: string; grande?: boolean }) {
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
    <Button variant="outline" size={grande ? "sm" : "xs"} title={dica} onClick={copiar}
      className="border-dashed border-warning bg-warning-muted font-semibold text-warning hover:border-solid hover:bg-warning-muted hover:text-warning dark:border-warning dark:bg-warning-muted dark:hover:bg-warning-muted">
      {estado === "ok" ? <><Ic n="ok" />Copiado</> : estado === "falhou" ? <>Copie: {cupom}</> : <><Ic n="cupom" />{cupom}</>}
    </Button>
  );
}

/** Cores dos níveis (erro, aviso, ok) para selos. */
export const TOM = {
  erro: "bg-destructive-muted text-destructive",
  aviso: "bg-warning-muted text-warning",
  ok: "bg-success-muted text-success",
} as const;

export function Selo({ tom, icone, children, title }: { tom?: keyof typeof TOM; icone?: NomeIcone; children: ReactNode; title?: string }) {
  return (
    <Badge variant="secondary" title={title} className={tom && TOM[tom]}>
      {icone && <Ic n={icone} />}{children}
    </Badge>
  );
}

const COMPAT = {
  erro: ["Não encaixa no seu PC", "Não encaixa"],
  aviso: ["Confira compatibilidade", "Confira"],
  ok: ["Compatível", "Compatível"],
} as const;
const ICO_COMPAT = { erro: "erro", aviso: "aviso", ok: "ok" } as const;

export function CompatTag({ n, curto }: { n?: "erro" | "aviso" | "ok" | null; curto?: boolean }) {
  if (!n) return null;
  const [longo, breve] = COMPAT[n];
  return <Selo tom={n} icone={ICO_COMPAT[n]}>{curto ? breve : longo}</Selo>;
}

/**
 * Foto do produto. Sem link, ou com um link que não carrega (os do Telegram expiram), aparece um ícone de
 * "sem imagem" sobre fundo cinza no lugar do espaço em branco. Vai dentro de um elemento com
 * `relative grid place-items-center overflow-hidden` (a caixa), que define o tamanho.
 */
export function Foto({ src, icone = "size-6" }: { src: string | null | undefined; icone?: string }) {
  const [falhou, setFalhou] = useState<string | null>(null); // o link que falhou (outro link tenta de novo)
  const ref = useRef<HTMLImageElement>(null);
  // a imagem pode ter falhado antes de o React assumir a página (veio no HTML): aí o onError não dispara
  useEffect(() => {
    const img = ref.current;
    if (img?.complete && !img.naturalWidth) setFalhou(img.getAttribute("src"));
  }, [src]);
  if (!src || falhou === src) {
    return <Ic n="caixa" className={cn("text-muted-foreground/70", icone)} />;
  }
  return (
    // <img> simples: o next/image passaria cada foto pelo otimizador do servidor, e estes links são externos e expiram
    // eslint-disable-next-line @next/next/no-img-element
    <img ref={ref} src={src} alt="" loading="lazy" decoding="async" onError={() => setFalhou(src)}
      className="absolute inset-0 size-full bg-white object-contain" />
  );
}

/** Caixa da foto: fundo cinza, que só aparece quando não há imagem. */
export const CAIXA_FOTO = "relative grid shrink-0 place-items-center overflow-hidden bg-muted"; // shrink-0: numa coluna flex, não encolhe abaixo da proporção

export function Miniatura({ imagem, className }: { imagem: string | null; className?: string }) {
  return (
    <div className={cn(CAIXA_FOTO, "size-14 shrink-0 rounded-lg border", className)}>
      <Foto src={imagem} icone="size-5" />
    </div>
  );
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

const ICO_NIVEL: Record<Nivel, NomeIcone> = { erro: "erro", aviso: "aviso", info: "info", ok: "ok" };
const COR_NIVEL: Record<Nivel, string> = {
  erro: "text-destructive",
  aviso: "[&>svg]:text-warning",
  info: "text-muted-foreground",
  ok: "text-muted-foreground [&>svg]:text-success",
};

export function MsgsCompat({ lista }: { lista: Resultado[] }) {
  return <>{lista.map((c, i) => (
    <div key={i} className={cn("flex gap-2 py-1 text-sm t-entrar [&>svg]:mt-0.5", COR_NIVEL[c.nivel])}>
      <Ic n={ICO_NIVEL[c.nivel]} /><span>{c.msg}</span>
    </div>
  ))}</>;
}

export function Specs({ specs }: { specs?: string[] }) {
  if (!specs?.length) return null;
  return <div className="flex flex-wrap gap-1">{specs.map((s) => <Badge key={s} variant="outline">{s}</Badge>)}</div>;
}

export function LinkCanal({ o }: { o: { link: string | null; link_direto?: string | null } }) {
  if (!o.link_direto || o.link_direto === o.link || !o.link) return null;
  return <> · <a href={o.link} target="_blank" rel="noopener noreferrer" title="Link original do post (afiliado)">link do canal</a></>;
}

/** Texto de "carregando" com um brilho passando (transitions.dev: shimmer text). */
export function Shimmer({ texto }: { texto: string }) {
  return <span className="t-shimmer" data-text={texto}>{texto}</span>;
}

/**
 * Uma peça numa lista (Meu PC, troca, montador): foto, informações, valor e, à direita, as ações.
 * No celular as ações descem para uma linha abaixo do valor.
 */
export function LinhaPeca({ imagem, tom, info, valor, acoes }: {
  imagem: string | null; tom?: "erro" | "aviso" | ""; info: ReactNode; valor: ReactNode; acoes?: ReactNode;
}) {
  return (
    <div className={cn("grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 border-b py-3 text-sm t-surgir md:grid-cols-[3.5rem_minmax(0,1fr)_auto]",
      tom && cn("-mx-2 my-1 rounded-lg border-transparent px-2", tom === "erro" ? "bg-destructive-muted" : "bg-warning-muted"))}>
      <Miniatura imagem={imagem} className="row-span-2" />
      <div className="col-start-2 flex min-w-0 flex-col gap-1">{info}</div>
      <div className="col-start-2 row-start-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">{valor}</div>
      {acoes && (
        <div className="col-start-2 row-start-3 mt-1 flex items-center gap-2 md:col-start-3 md:row-span-2 md:row-start-1 md:mt-0 md:flex-col md:items-end">
          {acoes}
        </div>
      )}
    </div>
  );
}

/** Linha pequena acima do título da peça (categoria, loja, quando). */
export function CatPeca({ children }: { children: ReactNode }) {
  return <span className="text-xs text-muted-foreground">{children}</span>;
}

export function TituloPeca({ href, children }: { href?: string | null; children: ReactNode }) {
  if (!href) return <span className="font-medium">{children}</span>;
  return <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium no-underline hover:underline">{children}</a>;
}

/** Valor em destaque e a linha menor ao lado ("R$ 999 · ≈ R$ 1.175 no cartão"). */
export function Valor({ children, title }: { children: ReactNode; title?: string }) {
  return <b className="font-semibold tabular-nums" title={title}>{children}</b>;
}
export function ValorSub({ children, title }: { children: ReactNode; title?: string }) {
  return <span className="text-xs text-muted-foreground tabular-nums" title={title}>{children}</span>;
}

const nenhum = () => () => {};
/**
 * "há 5 min" / data e hora. Só aparece no navegador: no servidor o relógio e o fuso são outros
 * (o HTML diria outra coisa e o React reclamaria ao assumir a página).
 */
export function Quando({ iso }: { iso: string }) {
  const noNavegador = useSyncExternalStore(nenhum, () => true, () => false);
  return <time dateTime={iso}>{noNavegador ? quando(iso) : null}</time>;
}

/** "Carregando…" pequeno, ou no meio da tela inteira. */
export function Carregando({ texto = "Carregando…", tela }: { texto?: string; tela?: boolean }) {
  return <p className={cn("text-sm", tela ? "py-32 text-center" : "mt-4")}><Shimmer texto={texto} /></p>;
}

/** Texto pequeno e apagado, para explicações. */
export function Nota({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("mt-4 text-xs text-muted-foreground", className)}>{children}</p>;
}

export function MsgErro({ children, className }: { children: ReactNode; className?: string }) {
  return <p role="alert" className={cn("mt-4 text-sm text-destructive t-entrar", className)}>{children}</p>;
}

const ICO_AVISO = { erro: "erro", aviso: "aviso", ok: "ok" } as const;

/** Alerta (sucesso, erro, atenção). */
export function Aviso({ tom, children, className }: { tom: keyof typeof TOM; children: ReactNode; className?: string }) {
  return (
    <Alert variant={tom === "erro" ? "destructive" : "default"} role="status"
      className={cn("mt-4 t-entrar", tom === "ok" && "*:[svg]:text-success", tom === "aviso" && "*:[svg]:text-warning", className)}>
      <Ic n={ICO_AVISO[tom]} />
      <AlertDescription className={cn(tom === "erro" && "text-destructive")}>{children}</AlertDescription>
    </Alert>
  );
}
