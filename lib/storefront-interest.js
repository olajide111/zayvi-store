// "Tell me when it opens": the only thing stored is an email address, the market
// and when it was given. Shared by the Next.js route and the Preview Lambda.
const interestMarkets = /** @type {const} */ (["GB", "NG"]);
const interestEmailPattern = /^[a-z0-9._%+\-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
const interestPerMarketLimit = 5000;

/**
 * @param {unknown} value
 * @returns {{ email: string, market: "GB" | "NG" } | null} null when anything is invalid
 */
function parseStorefrontInterest(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { email, market, consent, website } = /** @type {Record<string, unknown>} */ (value);
  if (typeof website === "string" && website.trim() !== "") return null; // honeypot, humans leave it empty
  if (consent !== true) return null;
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const cleanMarket = typeof market === "string" ? market.trim().toUpperCase() : "";
  if (cleanEmail.length > 160 || !interestEmailPattern.test(cleanEmail)) return null;
  if (!interestMarkets.includes(/** @type {any} */ (cleanMarket))) return null;
  return { email: cleanEmail, market: /** @type {"GB" | "NG"} */ (cleanMarket) };
}

module.exports = { interestMarkets, interestPerMarketLimit, parseStorefrontInterest };
