import type { MetadataRoute } from "next";

/** Manifiesto de app: nombre, icono y colores cuando el panel se abre como aplicación. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Panel Grado",
    short_name: "Panel Grado",
    description: "Entregas, asignaturas y calendario del CFGS",
    start_url: "/",
    display: "standalone",
    background_color: "#04060d",
    theme_color: "#04060d",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
