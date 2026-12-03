"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseDeliveryMarket, parseDeliveryUpdate, type MerchantDelivery } from "@/lib/merchant-delivery";
import { getMerchantPreviewSession } from "../../merchant-session";

type FormFields = { area: string; fee: string; minimumDays: string; maximumDays: string; revision: string };
type DeliveryFormState = { error?: string; values?: FormFields; saved?: MerchantDelivery };

function field(data: FormData, name: keyof FormFields, length: number) {
  const value = data.get(name);
  return typeof value === "string" ? value.slice(0, length + 1) : "";
}

function numberOfDays(value: string) {
  return /^\d{1,2}$/u.test(value) ? Number(value) : NaN;
}

export async function saveDeliverySettings(market: MerchantDelivery["market"], _state: DeliveryFormState, form: FormData): Promise<DeliveryFormState> {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  if (!parseDeliveryMarket(market)) return { error: "Choose a supported delivery market." };

  const values = {
    area: field(form, "area", 120),
    fee: field(form, "fee", 11),
    minimumDays: field(form, "minimumDays", 2),
    maximumDays: field(form, "maximumDays", 2),
    revision: field(form, "revision", 36),
  };
  const settings = parseDeliveryUpdate({
    ...values,
    minimumDays: numberOfDays(values.minimumDays),
    maximumDays: numberOfDays(values.maximumDays),
    revision: values.revision || null,
  });
  if (!settings) return { error: "Check the delivery area, fee and delivery range. Use up to 90 business days.", values };

  try {
    const saved = await session.runtime.delivery.save(session.token, settings, market);
    if ("conflict" in saved) {
      return { error: "Delivery details changed since you opened this page. Reload before saving again.", values };
    }
    revalidatePath("/platform/app/workspace/delivery");
    return { saved };
  } catch {
    console.warn("merchant_delivery_save_unconfirmed");
    return { error: "We couldn’t confirm the save. Your entries are still here.", values };
  }
}
