import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // no next dev, só localhost é liberado por padrão; isso deixa abrir também por 127.0.0.1 sem bloquear o HMR
  allowedDevOrigins: ["127.0.0.1"],
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
