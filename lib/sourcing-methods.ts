export const sourcingMethodLabels = {
  own: "Your Products",
  print: "Print on Demand",
  cj: "CJ Dropshipping",
  link: "Source by Link",
} as const;

export function managedSourcingMethod(value: unknown): "print" | "cj" | undefined {
  return value === "print" || value === "cj" ? value : undefined;
}
