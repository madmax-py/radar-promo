import { createCn } from "cn/engine";
import tabelas from "./cn-tables";

/**
 * Junta classes e resolve conflitos do Tailwind (como clsx + tailwind-merge). As tabelas vêm do `cn build`,
 * só com as classes que o projeto usa: o next.config as regenera a cada build.
 */
export const cn = createCn(tabelas);
