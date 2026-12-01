import type { NextConfig } from "next";
import { withCn } from "cn/next";

const nextConfig: NextConfig = {
  // no next dev, só localhost é liberado por padrão; isso deixa abrir também por 127.0.0.1 sem bloquear o HMR
  allowedDevOrigins: ["127.0.0.1"],
  cacheComponents: true,
  partialPrefetching: true,
};

// O `cn` usa tabelas só com as classes do Tailwind que o projeto usa (src/lib/cn-tables.ts),
// regeneradas a cada build e, no `next dev`, quando um arquivo muda. Fica bem menor que as tabelas completas.
export default withCn(nextConfig, { content: ["src/**/*.{ts,tsx}"], out: "src/lib/cn-tables.ts" });
