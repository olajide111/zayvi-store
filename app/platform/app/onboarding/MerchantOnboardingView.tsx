import Image from "next/image";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import ZayviWordmark from "@/components/ZayviWordmark";
import { MERCHANT_REGISTRATION_START, MERCHANT_SIGN_IN_START, MERCHANT_SIGN_IN_LOGOUT } from "@/lib/owner-auth-http";
import type { OwnerStoreSummary } from "@/lib/owner-store-summary-rpc";
import MerchantAccountAction from "./MerchantAccountAction";
import StoreSetupGuide from "./StoreSetupGuide";
import styles from "../../platform.module.css";
import s from "./merchant-entry.module.css";

type Failure = "signup" | "signup authenticator" | "sign in" | "unavailable";
type Props =
  | { store: Pick<OwnerStoreSummary, "name" | "status">; failedAction?: never; accountEnabled?: never; destination?: never; intent?: never }
  | { store?: never; accountEnabled?: boolean; destination?: string; failedAction?: Failure; intent?: "signup" | "signin" };

const entryPath = "/platform/app/onboarding";
const signUpHref = entryPath + "?intent=signup";

export default function MerchantOnboardingView({ store, failedAction, accountEnabled, destination, intent }: Props) {
  const recoveringSignup = failedAction === "signup" || failedAction === "signup authenticator";
  const signingUp = recoveringSignup || (!destination && failedAction !== "sign in" && intent === "signup");
  const signInQuery = new URLSearchParams({ intent: "signin" });
  if (destination) signInQuery.set("resume", destination);
  const signInAction = destination ? MERCHANT_SIGN_IN_START + "?" + new URLSearchParams({ resume: destination }) : MERCHANT_SIGN_IN_START;
  const failedMessage = failedAction === "unavailable"
    ? "Merchant account access is currently unavailable in Preview."
    : failedAction === "signup authenticator" ? "Your email is verified. Use Finish account setup and sign in with the same email to set up your authenticator."
      : failedAction === "signup" ? "We couldn’t complete signup. Use Finish account setup if you already verified your email."
      : failedAction ? "We couldn’t complete sign-in. Start a fresh sign-in from this page and have your authenticator ready." : undefined;

  if (store || !accountEnabled) {
    return (
      <div className={s.entry}>
        <section className={s.briefIntro} aria-labelledby="merchant-entry-heading">
          <h1 id="merchant-entry-heading">{store ? "Your store brief" : "Prepare your store"}</h1>
          {failedMessage && <p className={s.error} role="alert">{failedMessage}</p>}
          {store ? (
            <>
              <p>You’re signed in to <strong>{store.name}</strong>.</p>
              <dl className={styles.onboardingSummary}><div><dt>Store status</dt><dd>{store.status === "draft" ? "Draft" : "Active"}</dd></div></dl>
              <div className={s.actions}>
                <Link className={s.primary} href="/platform/app/workspace">Open store workspace</Link>
                <MerchantAccountAction action={MERCHANT_SIGN_IN_LOGOUT} label="Sign out" pendingLabel="Signing out…" />
              </div>
            </>
          ) : <p>Use this brief to plan your store name, first market and fulfilment. It saves in this browser.</p>}
        </section>
        <div className={s.briefStandalone}><StoreSetupGuide linkedStoreName={store?.name} /></div>
      </div>
    );
  }

  return (
    <div className={s.accountPage} data-merchant-account-entry>
      <div className={s.entry}>
        <header className={s.accountHeader}>
          <Link href="/platform" className={s.wordmark} aria-label="Zayvi for merchants"><ZayviWordmark alt="" /></Link>
          <a className={s.support} href="mailto:hello@zayvi.store">Contact support</a>
        </header>
        <div className={s.panel}>
          <section className={s.card} aria-labelledby="merchant-entry-heading">
            <nav aria-label="Merchant account" className={s.mode}>
              <Link href={entryPath + "?" + signInQuery} aria-current={!signingUp ? "page" : undefined}>Sign in</Link>
              <Link href={signUpHref} aria-current={signingUp ? "page" : undefined}>Create an account</Link>
            </nav>
            <div className={s.intro}>
              <h1 id="merchant-entry-heading">{signingUp ? "Create your account" : "Sign in to Zayvi"}</h1>
              <p>{signingUp
                ? "Choose a store name to get started. Next, you’ll verify your email and set up your authenticator."
                : destination ? "Sign in again to return to the page you opened."
                  : "Open your merchant workspace with your email, password and authenticator."}</p>
            </div>
            {failedMessage && <p className={s.error} role="alert">{failedMessage}</p>}
            {signingUp ? (
              <>
                <div className={s.cta}>
                  <MerchantAccountAction action={MERCHANT_REGISTRATION_START} label="Create merchant account" pendingLabel="Opening secure signup…" primary>
                    <label htmlFor="merchant-store-name">Store name</label>
                    <input id="merchant-store-name" name="storeName" required maxLength={80} autoComplete="organization" placeholder="e.g. Willow Goods" />
                  </MerchantAccountAction>
                </div>
                <details className={s.details} open={recoveringSignup || undefined}>
                  <summary>Already verified your email?</summary>
                  <p>Use the email and store name you signed up with. Cognito will guide you through setting up your authenticator.</p>
                  <MerchantAccountAction action={MERCHANT_REGISTRATION_START} label="Finish account setup" pendingLabel="Opening secure sign-in…">
                    <input type="hidden" name="mode" value="resume" />
                    <label htmlFor="merchant-recovery-store-name">Store name</label>
                    <input id="merchant-recovery-store-name" name="storeName" required maxLength={80} autoComplete="organization" />
                  </MerchantAccountAction>
                </details>
              </>
            ) : (
              <div className={s.cta}>
                <MerchantAccountAction action={signInAction} label="Sign in to your merchant account" pendingLabel="Opening secure sign-in…" primary />
              </div>
            )}
          </section>
          <div className={s.photo}>
            <Image src="/demo-photos/merchant-portrait.webp" alt="" fill unoptimized />
          </div>
        </div>
        <details className={s.briefDisclosure}>
          <summary>
            <span>Prepare a store brief <small>Optional</small></span>
            <ChevronDown size={18} aria-hidden />
          </summary>
          <StoreSetupGuide />
        </details>
      </div>
    </div>
  );
}
