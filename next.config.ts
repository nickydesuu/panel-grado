import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Servidor autónomo (.next/standalone/server.js) que la app de Electron arranca por dentro.
  output: "standalone",
  // Paquetes solo de servidor: que Next no intente empaquetarlos.
  serverExternalPackages: ["node-ical", "playwright", "playwright-core", "@prisma/client", ".prisma/client", "@prisma/adapter-libsql", "@libsql/client"],
  // El motor de Prisma (un .dll.node) a veces no se detecta solo: se incluye a mano.
  outputFileTracingIncludes: {
    "/**": ["./node_modules/.prisma/client/**/*", "./node_modules/@prisma/client/**/*"],
  },
  // Nota: NO usar outputFileTracingExcludes con patrones como "./dist/**": también encajan con
  // node_modules/next/dist/… y rompen el servidor. Lo que sobra lo quita scripts/prepare-standalone.cjs.
  // La app no usa la optimización de imágenes de Next (evita depender de "sharp").
  images: { unoptimized: true },
};

export default nextConfig;
