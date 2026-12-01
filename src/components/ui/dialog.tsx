import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Rodapé de botões de um painel (encosta nas bordas do modal). */
export function DialogFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div data-slot="dialog-footer"
      className={cn("-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end", className)}
      {...props} />
  );
}
