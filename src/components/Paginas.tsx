"use client";
/** Navegação entre páginas (ofertas e tabelas do admin) e a paginação de listas que já estão no navegador. */
import { useState } from "react";
import {
  Pagination, PaginationContent, PaginationEllipsis, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious,
} from "@/components/ui/pagination";
import { cn } from "@/lib/utils";
import { paginasVisiveis } from "./util";

/** Quantas linhas por página nas tabelas do admin. */
export const POR_PAGINA_TABELA = 20;

/**
 * Some quando só tem uma página. `link` dá o endereço de cada página (para abrir em outra aba com o botão do meio);
 * sem ele, os links não levam a lugar nenhum e o clique só troca a página aqui.
 */
export function Paginas({ atual, total, onIr, link, className }: {
  atual: number; total: number; onIr: (n: number) => void; link?: (n: number) => string; className?: string;
}) {
  if (total <= 1) return null;
  const href = (n: number) => (link ? link(n) : "#");
  const ir = (n: number) => (e: React.MouseEvent) => {
    e.preventDefault();
    if (n >= 1 && n <= total && n !== atual) onIr(n);
  };
  return (
    <Pagination className={cn("mt-8", className)}>
      <PaginationContent>
        <PaginationItem>
          <PaginationPrevious href={href(atual - 1)} text="Anterior" aria-label="Página anterior" onClick={ir(atual - 1)}
            aria-disabled={atual === 1} className={cn(atual === 1 && "pointer-events-none opacity-50")} />
        </PaginationItem>
        {paginasVisiveis(atual, total).map((n, i) => (
          <PaginationItem key={n === "…" ? `r${i}` : n}>
            {n === "…" ? <PaginationEllipsis /> : (
              <PaginationLink href={href(n)} isActive={n === atual} aria-label={`Página ${n}`} onClick={ir(n)}>{n}</PaginationLink>
            )}
          </PaginationItem>
        ))}
        <PaginationItem>
          <PaginationNext href={href(atual + 1)} text="Próxima" aria-label="Próxima página" onClick={ir(atual + 1)}
            aria-disabled={atual === total} className={cn(atual === total && "pointer-events-none opacity-50")} />
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );
}

/** Pagina uma lista que já veio inteira. Se a lista encolher (ex.: excluiu uma conta), fica na última página que sobrou. */
export function usePaginado<T>(lista: T[], porPagina = POR_PAGINA_TABELA) {
  const [pedida, setPedida] = useState(1);
  const total = Math.max(1, Math.ceil(lista.length / porPagina));
  const atual = Math.min(pedida, total);
  return {
    itens: lista.slice((atual - 1) * porPagina, atual * porPagina),
    nav: { atual, total, onIr: setPedida },
  };
}
