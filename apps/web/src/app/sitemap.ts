/**
 * sitemap.xml (épico 8.11): as páginas públicas do site.
 * Recebe: nada. Devolve: as URLs públicas (raiz, /conectar, a oferta da Vitrine IA do 8.30, o relatório de exemplo do 8.26, /privacidade e /termos).
 */
import type { MetadataRoute } from "next";
import { siteOrigin } from "@/server/oauth/server";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/conectar", "/vitrine-ia", "/relatorio-exemplo", "/privacidade", "/termos"].map((p) => ({ url: `${siteOrigin()}${p}` }));
}
