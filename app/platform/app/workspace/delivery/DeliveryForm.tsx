"use client";

import { useActionState } from "react";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import type { MerchantDelivery } from "@/lib/merchant-delivery";
import { saveDeliverySettings } from "./actions";
import styles from "../../../platform.module.css";

export default function DeliveryForm({ delivery }: { delivery: MerchantDelivery }) {
  const [state, submit, pending] = useActionState(saveDeliverySettings.bind(null, delivery.market), {});
  const values = state.values ?? state.saved?.settings ?? delivery.settings;
  const { currency } = INITIAL_MARKETS[delivery.market];

  return (
    <form action={submit} aria-busy={pending}>
      <input type="hidden" name="revision" value={values?.revision ?? ""} />
      {state.saved && <p className={styles.merchantDraftSaved} role="status">Delivery settings saved.</p>}
      {state.error && <p className={styles.onboardingFeedback} role="alert">{state.error}</p>}
      <fieldset key={JSON.stringify(values ?? {})} disabled={pending}>
        <label htmlFor="delivery-area">Delivery area</label>
        <input id="delivery-area" name="area" placeholder="Cities or regions you deliver to"
          required maxLength={120} defaultValue={values?.area} />
        <label htmlFor="delivery-fee">Standard delivery fee ({currency})</label>
        <input id="delivery-fee" name="fee" type="number" min="0" max="99999999.99" step="0.01"
          inputMode="decimal" required defaultValue={values?.fee} aria-describedby="delivery-fee-help" />
        <p id="delivery-fee-help" className={styles.deliveryFieldHelp}>Enter 0 for free delivery.</p>
        <div className={styles.merchantDeliveryDays}>
          <div>
            <label htmlFor="delivery-minimum">Minimum business days</label>
            <input id="delivery-minimum" name="minimumDays" type="number" min="0" max="90" step="1"
              inputMode="numeric" required defaultValue={values?.minimumDays} />
          </div>
          <div>
            <label htmlFor="delivery-maximum">Maximum business days</label>
            <input id="delivery-maximum" name="maximumDays" type="number" min="0" max="90" step="1"
              inputMode="numeric" required defaultValue={values?.maximumDays} />
          </div>
        </div>
        <button type="submit" className={styles.primary}>{pending ? "Saving delivery…" : "Save delivery settings"}</button>
      </fieldset>
    </form>
  );
}
