"use client";
/**
 * Painéis (Dialog e Sheet do shadcn). Ficam num arquivo à parte para não entrar no pacote da página:
 * o Radar carrega este módulo e o conteúdo de cada painel só quando um painel é aberto.
 */
import { createContext, useContext, useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { Ic, type NomeIcone } from "./Icones";

const TipoPainel = createContext<"modal" | "gaveta">("modal");

/** Cabeçalho do painel: título (com ícone e um botão opcional antes) e a descrição. O X é o do shadcn. */
export function PainelTopo({ icone, antes, children, descricao }: {
  icone?: NomeIcone; antes?: ReactNode; children: ReactNode; descricao?: ReactNode;
}) {
  const gaveta = useContext(TipoPainel) === "gaveta";
  const Header = gaveta ? SheetHeader : DialogHeader;
  const Title = gaveta ? SheetTitle : DialogTitle;
  const Description = gaveta ? SheetDescription : DialogDescription;
  return (
    <Header className="pr-12">
      <div className="flex items-center gap-2">
        {antes}
        <Title className="flex min-w-0 items-center gap-2">{icone && <Ic n={icone} />}{children}</Title>
      </div>
      {descricao && <Description>{descricao}</Description>}
    </Header>
  );
}

/** Conteúdo que rola abaixo do cabeçalho. */
export function PainelCorpo({ children }: { children: ReactNode }) {
  const gaveta = useContext(TipoPainel) === "gaveta";
  return <div className={cn("min-h-0 flex-1 overflow-y-auto", gaveta ? "px-4 pb-4" : "-mx-4 px-4")}>{children}</div>;
}

/**
 * Dialog centralizado ou Sheet lateral. Esc, clique fora e o X tocam a animação de saída;
 * só depois o pai desmonta o painel.
 */
export function Painel({ tipo, onFechar, children, largura = "normal" }: {
  tipo: "modal" | "gaveta"; onFechar: () => void; children: ReactNode; largura?: "estreito" | "normal" | "largo";
}) {
  const [aberto, setAberto] = useState(true);
  const raiz = { open: aberto, onOpenChange: setAberto, onOpenChangeComplete: (a: boolean) => !a && onFechar() };
  return (
    <TipoPainel.Provider value={tipo}>
      {tipo === "gaveta" ? (
        <Sheet {...raiz}>
          <SheetContent side="right" className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">{children}</SheetContent>
        </Sheet>
      ) : (
        <Dialog {...raiz}>
          <DialogContent className={cn("flex max-h-[calc(100dvh-2rem)] flex-col",
            largura === "estreito" ? "sm:max-w-sm" : largura === "largo" ? "sm:max-w-3xl" : "sm:max-w-2xl")}>
            {children}
          </DialogContent>
        </Dialog>
      )}
    </TipoPainel.Provider>
  );
}
