/**
 * Facts the store owner must supply before Hammy opens for orders.
 * A value left as null is shown to shoppers as "to be confirmed" and is listed
 * by hammyPolicyGaps(), which launch checks use. Nothing here is guessed: UK
 * delivery cost and timing must come from the verified Printful variant check.
 */
export type HammyStorePolicy = {
  operatorName: string | null;
  contactEmail: string | null;
  contactReplyTime: string | null;
  ukDeliveryEstimate: string | null;
  ukDeliveryCharge: string | null;
  returnAddress: string | null;
};

export const HAMMY_STORE_POLICY: HammyStorePolicy = {
  operatorName: null,
  contactEmail: 'oohize@gmail.com',
  contactReplyTime: '1 to 2 working days',
  ukDeliveryEstimate: '3 to 7 working days',
  ukDeliveryCharge: '£3.99, free on orders over £80',
  returnAddress: null,
};

const labels: Record<keyof HammyStorePolicy, string> = {
  operatorName: 'Store operator name',
  contactEmail: 'Customer support email',
  contactReplyTime: 'Support reply time',
  ukDeliveryEstimate: 'UK delivery estimate',
  ukDeliveryCharge: 'UK delivery charge',
  returnAddress: 'Returns address',
};

export function hammyPolicyGaps(policy: HammyStorePolicy = HAMMY_STORE_POLICY): string[] {
  return (Object.keys(labels) as (keyof HammyStorePolicy)[]).filter((key) => !policy[key]?.trim()).map((key) => labels[key]);
}

export function hammyPolicyValue(policy: HammyStorePolicy, key: keyof HammyStorePolicy): string {
  return policy[key]?.trim() || 'to be confirmed before launch';
}
