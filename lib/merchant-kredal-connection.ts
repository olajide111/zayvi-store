export const merchantKredalStatuses = ["pending", "active", "revoked"] as const;
export type MerchantKredalStatus = (typeof merchantKredalStatuses)[number];
export type MerchantKredalConnection = {
  id: string;
  status: MerchantKredalStatus;
  approvalUrl: string | null;
};
export type MerchantKredalSetup = { ready: boolean; connection: MerchantKredalConnection | null };

export function parseMerchantKredalConnection(value: unknown): MerchantKredalConnection | null {
  if (!value || typeof value !== "object") return null;
  const { id, status, approvalUrl } = value as Record<string, unknown>;
  if (typeof id !== "string" || !/^kc_[A-Za-z0-9._:-]{1,180}$/.test(id) ||
      !merchantKredalStatuses.some(item => item === status)) return null;
  if (approvalUrl !== null) {
    if (status !== "pending" || typeof approvalUrl !== "string" || approvalUrl.length > 2048) return null;
    try {
      const url = new URL(approvalUrl);
      if (url.protocol !== "https:" || url.username || url.password || url.port ||
          !["kredal.africa", "pay.kredal.africa", "app.kredal.africa"].includes(url.hostname)) return null;
    } catch {
      return null;
    }
  }
  return { id, status: status as MerchantKredalStatus, approvalUrl };
}
