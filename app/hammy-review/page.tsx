import { hammyCareTopic } from "@/lib/hammy-customer-care";
import HammyShop from "@/components/pilots/HammyShop";
import { hammyDepartment, readHammyFilters, type HammyRoute, type HammyQuery } from "@/lib/hammy-navigation";

export const dynamic = "force-dynamic";

// Served only on the review hostname (see proxy.ts). Same shop as the admin preview, but links stay on "/".
export default async function HammyReviewShop({ searchParams }: { searchParams: Promise<HammyQuery> }) {
  const query = await searchParams;
  const department = hammyDepartment(query.department);
  const view = (typeof query.view === "string" && ["home", "collection", "product", "bag", "help"].includes(query.view) ? query.view : department ? "collection" : "home") as HammyRoute["view"];
  const product = typeof query.product === "string" ? query.product.slice(0, 100) : undefined;
  return <HammyShop basePath="/" route={{ view, department, product, helpTopic: hammyCareTopic(query.topic), filters: readHammyFilters(query, department) }} />;
}
