import type { MetadataRoute } from "next";
import { buildRobots } from "@/lib/seo/sitemap";
import { indexingAllowed, resolveSiteOrigin } from "@/lib/seo/site";

export default function robots(): MetadataRoute.Robots {
  return buildRobots({ origin: resolveSiteOrigin(process.env), indexing: indexingAllowed(process.env) });
}
