import BuyerTestCheckout from "./test-checkout";

export default async function Page({ searchParams }: {
  searchParams: Promise<{ order?: string | string[]; returned?: string | string[] }>;
}) {
  const { order, returned } = await searchParams;
  const reference = typeof order === "string" && /^[A-Za-z0-9_.:-]{1,64}$/.test(order) ? order : "";
  return <BuyerTestCheckout key={reference} orderNumber={reference} returned={returned === "1"} />;
}
