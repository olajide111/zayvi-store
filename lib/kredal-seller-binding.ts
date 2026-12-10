type Seller = { id: string; name: string };

export function kredalSellerBinding(provider: unknown, connectionId: string, seller: Seller) {
  if (!provider || typeof provider !== "object") return "unconfirmed";
  const connection = provider as Record<string, unknown>;
  if (connection.id !== connectionId) return "unconfirmed";
  if (typeof connection.seller_ref !== "string" || !connection.seller_ref) return "unconfirmed";
  if (connection.seller_ref !== seller.id) return "different_store";
  if (connection.status === "revoked") return "revoked";
  if (connection.status === "pending") return "pending";
  if (connection.status !== "active" || typeof connection.business_name !== "string") return "unconfirmed";

  const normalize = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  const payee = normalize(connection.business_name);
  return !payee ? "unconfirmed" : payee === normalize(seller.name) ? "active" : "different_payee";
}
