"use client";
/**
 * Painéis: modal centralizado ou gaveta lateral, sobre o <dialog> nativo do navegador (ele já prende o foco,
 * fecha com Esc, deixa o resto da página inerte e devolve o foco ao sair). Ficam num arquivo à parte:
 * o Radar carrega este módulo e o conteúdo de cada painel só quando um painel é aberto.
 */
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Ic, type NomeIcone } from "./Icones";

const Ctx = createContext<{ gaveta: boolean; titulo: string; descricao: string }>({ gaveta: false, titulo: "", descricao: "" });

/** Cabeçalho do painel: título (com ícone e um botão opcional antes) e a descrição. */
export function PainelTopo({ icone, antes, children, descricao }: {
  icone?: NomeIcone; antes?: ReactNode; children: ReactNode; descricao?: ReactNode;
}) {
  const { gaveta, titulo, descricao: idDescricao } = useContext(Ctx);
  return (
    <div data-slot={gaveta ? "sheet-header" : "dialog-header"} className={cn("flex flex-col pr-12", gaveta ? "gap-0.5 p-4" : "gap-2")}>
      <div className="flex items-center gap-2">
        {antes}
        <h2 id={titulo} className={cn("flex min-w-0 items-center gap-2 font-heading text-base font-medium", gaveta ? "text-foreground" : "leading-none")}>
          {icone && <Ic n={icone} />}{children}
        </h2>
      </div>
      {descricao && <p id={idDescricao} className="text-sm text-muted-foreground">{descricao}</p>}
    </div>
  );
}

/** Conteúdo que rola abaixo do cabeçalho. */
export function PainelCorpo({ children }: { children: ReactNode }) {
  const { gaveta } = useContext(Ctx);
  return <div className={cn("min-h-0 flex-1 overflow-y-auto", gaveta ? "px-4 pb-4" : "-mx-4 px-4")}>{children}</div>;
}

// a página não rola por trás enquanto há um painel aberto (pode haver dois: a gaveta e um modal sobre ela)
let abertos = 0;
function travarRolagem() {
  if (abertos++ === 0) document.documentElement.style.overflow = "hidden";
  return () => {
    if (--abertos === 0) document.documentElement.style.overflow = "";
  };
}

/** Quanto dura a animação de saída (ms); o painel só some do DOM depois dela. */
const SAIDA = { modal: 100, gaveta: 200 };

/**
 * Modal centralizado ou gaveta à direita. Esc, clique fora e o X tocam a animação de saída;
 * só depois o pai desmonta o painel (onFechar).
 */
export function Painel({ tipo, onFechar, children, largura = "normal" }: {
  tipo: "modal" | "gaveta"; onFechar: () => void; children: ReactNode; largura?: "estreito" | "normal" | "largo";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [fechando, setFechando] = useState(false);
  const fechouAqui = useRef(false);
  const titulo = useId(), descricao = useId();
  const gaveta = tipo === "gaveta";
  const onFecharRef = useRef(onFechar);
  useEffect(() => {
    onFecharRef.current = onFechar;
  }, [onFechar]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    // Fechado pelo navegador sem passar pelo cancel (raro: Esc repetido). O evento chega depois, numa tarefa à parte:
    // se o painel já foi desmontado (ou reaberto, no StrictMode do dev), não é o usuário fechando.
    const aoFechar = () => !d.open && !fechouAqui.current && onFecharRef.current();
    d.addEventListener("close", aoFechar);
    d.showModal();
    const destravar = travarRolagem();
    return () => {
      d.removeEventListener("close", aoFechar);
      destravar();
      if (d.open) d.close();
    };
  }, []);

  const fechar = useCallback(() => setFechando(true), []);
  useEffect(() => {
    if (!fechando) return;
    const reduzido = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = setTimeout(() => {
      // fecha ainda na página, para o navegador devolver o foco a quem abriu; depois o pai desmonta
      fechouAqui.current = true;
      ref.current?.close();
      onFecharRef.current();
    }, reduzido ? 0 : SAIDA[tipo]);
    return () => clearTimeout(t);
  }, [fechando, tipo]);

  // clique fora = no fundo (o próprio <dialog>, fora do conteúdo); conta só se o clique começou lá também
  const comecouFora = useRef(false);

  return (
    <Ctx.Provider value={{ gaveta, titulo, descricao }}>
      <dialog ref={ref} aria-labelledby={titulo} aria-describedby={descricao}
        data-slot={gaveta ? "sheet-content" : "dialog-content"} data-open={fechando ? undefined : ""} data-closed={fechando ? "" : undefined}
        onCancel={(e) => {
          e.preventDefault(); // Esc: anima antes de fechar
          fechar();
        }}
        onPointerDown={(e) => (comecouFora.current = e.target === e.currentTarget)}
        onClick={(e) => e.target === e.currentTarget && comecouFora.current && fechar()}
        className={cn(
          "painel flex-col overflow-hidden border-0 bg-popover p-0 text-sm text-popover-foreground open:flex",
          gaveta
            ? "inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-full border-l shadow-lg sm:max-w-md"
            : cn("m-auto max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] rounded-xl ring-1 ring-foreground/10",
              largura === "estreito" ? "sm:max-w-sm" : largura === "largo" ? "sm:max-w-3xl" : "sm:max-w-2xl"),
        )}>
        <div className={cn("flex min-h-0 flex-1 flex-col", gaveta ? "gap-0" : "gap-4 p-4")}>
          {children}
        </div>
        <Button variant="ghost" size="icon-sm" data-slot={gaveta ? "sheet-close" : "dialog-close"} aria-label="Fechar"
          className={cn("absolute", gaveta ? "top-3 right-3" : "top-2 right-2")} onClick={fechar}>
          <Ic n="x" />
        </Button>
      </dialog>
    </Ctx.Provider>
  );
}
