/**
 * Product pricing layer.
 * Turns supplier/unit cost + optional margin and services into a calculated customer price.
 * Used when approving discovery candidates and available for the merchant product flow.
 *
 * If cost is missing or invalid, returns null so the caller must set a price manually.
 */

export type PricingService = {
  id: string;
  label: string;
  type: "percentage" | "fixed";
  value: number;
};

export type PricingInput = {
  unitCost: number | null | undefined;
  currency: string;
  marketCode: "GB" | "NG";
  marginPercent?: number;
  services?: PricingService[];
  roundTo?: number;
};

export type PricingResult = {
  customerPrice: number | null;
  currency: string;
  breakdown: {
    unitCost: number | null;
    marginAmount: number;
    servicesTotal: number;
    rawTotal: number | null;
  };
  note: string;
};

const DEFAULT_MARGIN = 50;

export function calculateCustomerPrice(input: PricingInput): PricingResult {
  const { unitCost, currency, marginPercent = DEFAULT_MARGIN, services = [], roundTo } = input;

  if (unitCost === null || unitCost === undefined || !Number.isFinite(unitCost) || unitCost < 0) {
    return {
      customerPrice: null,
      currency,
      breakdown: {
        unitCost: null,
        marginAmount: 0,
        servicesTotal: 0,
        rawTotal: null,
      },
      note: "No unit cost provided. Set customer price manually.",
    };
  }

  const marginAmount = unitCost * (marginPercent / 100);
  let servicesTotal = 0;

  for (const service of services) {
    if (!Number.isFinite(service.value) || service.value < 0) continue;
    if (service.type === "percentage") {
      servicesTotal += unitCost * (service.value / 100);
    } else {
      servicesTotal += service.value;
    }
  }

  let rawTotal = unitCost + marginAmount + servicesTotal;

  if (roundTo && roundTo > 0) {
    rawTotal = Math.round(rawTotal / roundTo) * roundTo;
  } else if (currency === "NGN") {
    rawTotal = Math.round(rawTotal);
  } else {
    rawTotal = Math.round(rawTotal * 100) / 100;
  }

  const note =
    services.length > 0
      ? `Cost ${unitCost} + ${marginPercent}% margin + ${services.length} service(s)`
      : `Cost ${unitCost} + ${marginPercent}% margin`;

  return {
    customerPrice: rawTotal,
    currency,
    breakdown: {
      unitCost,
      marginAmount,
      servicesTotal,
      rawTotal,
    },
    note,
  };
}
