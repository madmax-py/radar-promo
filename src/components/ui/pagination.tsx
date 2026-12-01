import type { ComponentProps } from "react";
import { Ic } from "@/components/Icones";
import { cn } from "@/lib/utils";
import { buttonVariants, type VariantesBotao } from "./button";

export function Pagination({ className, ...props }: ComponentProps<"nav">) {
  return <nav aria-label="Paginação" data-slot="pagination" className={cn("mx-auto flex w-full justify-center", className)} {...props} />;
}

export function PaginationContent({ className, ...props }: ComponentProps<"ul">) {
  return <ul data-slot="pagination-content" className={cn("flex items-center gap-0.5", className)} {...props} />;
}

export function PaginationItem(props: ComponentProps<"li">) {
  return <li data-slot="pagination-item" {...props} />;
}

type PropsLink = { isActive?: boolean; size?: VariantesBotao["size"] } & ComponentProps<"a">;

/** Link com cara de botão (a página atual fica com borda). */
export function PaginationLink({ className, isActive, size = "icon", ...props }: PropsLink) {
  return (
    <a aria-current={isActive ? "page" : undefined} data-slot="pagination-link" data-active={isActive}
      className={buttonVariants({ variant: isActive ? "outline" : "ghost", size, className })} {...props} />
  );
}

export function PaginationPrevious({ className, text = "Anterior", ...props }: PropsLink & { text?: string }) {
  return (
    <PaginationLink size="default" className={cn("pl-1.5!", className)} {...props}>
      <Ic n="anterior" data-icon="inline-start" />
      <span className="hidden sm:block">{text}</span>
    </PaginationLink>
  );
}

export function PaginationNext({ className, text = "Próxima", ...props }: PropsLink & { text?: string }) {
  return (
    <PaginationLink size="default" className={cn("pr-1.5!", className)} {...props}>
      <span className="hidden sm:block">{text}</span>
      <Ic n="proximo" data-icon="inline-end" />
    </PaginationLink>
  );
}

export function PaginationEllipsis({ className, ...props }: ComponentProps<"span">) {
  return (
    <span aria-hidden data-slot="pagination-ellipsis" className={cn("flex size-8 items-center justify-center", className)} {...props}>
      <Ic n="reticencias" />
    </span>
  );
}
