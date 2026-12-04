/**
 * Content-Security-Policy builder (Team Two draft, NOT wired in).
 *
 * A CSP tells the browser which sites the page may load scripts, images and
 * frames from, so an injected script cannot run or send data elsewhere.
 * This file only builds the header text. Turning it on is Team One's decision
 * (see docs/team-two/csp.md): start in report-only mode, read the reports, then enforce.
 */

export type CspOptions = {
  /** Per-request random value that lets Next.js's own inline scripts run. Omit to allow inline scripts (weaker). */
  nonce?: string;
  /** "development" adds eval for hot reload. Everything else is treated as production. */
  environment?: string;
  /** Square sandbox hosts are allowed only on Preview. */
  squareSandbox?: boolean;
  /** Extra https origins for pictures, for example a supplier image host. Pictures from any https site are allowed by default because supplier feeds supply image links. */
  extraImageOrigins?: string[];
  /** Where the browser should send violation reports (a path or https URL). */
  reportUri?: string;
};

const SQUARE_SCRIPT = "https://web.squarecdn.com";
const SQUARE_SANDBOX_SCRIPT = "https://sandbox.web.squarecdn.com";
const SQUARE_API = "https://connect.squareup.com";
const SQUARE_SANDBOX_API = "https://connect.squareupsandbox.com";
const COGNITO = "https://cognito-idp.eu-west-2.amazonaws.com";

function isSafeOrigin(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.origin === value;
  } catch {
    return false;
  }
}

export function buildContentSecurityPolicy(options: CspOptions = {}): string {
  const development = options.environment === "development";
  const sandbox = Boolean(options.squareSandbox);

  const script = [
    "'self'",
    options.nonce ? `'nonce-${options.nonce}' 'strict-dynamic'` : "'unsafe-inline'",
    SQUARE_SCRIPT,
    ...(sandbox ? [SQUARE_SANDBOX_SCRIPT] : []),
    ...(development ? ["'unsafe-eval'"] : []),
  ];

  const connect = [
    "'self'",
    COGNITO,
    SQUARE_API,
    SQUARE_SCRIPT,
    ...(sandbox ? [SQUARE_SANDBOX_API, SQUARE_SANDBOX_SCRIPT] : []),
    ...(development ? ["ws:", "http://localhost:*"] : []),
  ];

  const images = [
    "'self'",
    "data:",
    "blob:",
    "https:",
    ...(options.extraImageOrigins ?? []).filter(isSafeOrigin),
  ];

  const directives: Array<[string, string[]]> = [
    ["default-src", ["'self'"]],
    ["script-src", script],
    // Many components set style attributes, so inline styles stay allowed. Scripts are the real risk.
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", images],
    ["font-src", ["'self'", "data:"]],
    ["connect-src", connect],
    ["frame-src", ["'self'", SQUARE_SCRIPT, ...(sandbox ? [SQUARE_SANDBOX_SCRIPT] : [])]],
    ["frame-ancestors", ["'self'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["worker-src", ["'self'", "blob:"]],
    ["manifest-src", ["'self'"]],
  ];

  const parts = directives.map(([name, values]) => `${name} ${values.join(" ")}`);
  if (!development) parts.push("upgrade-insecure-requests");
  if (options.reportUri) parts.push(`report-uri ${options.reportUri}`);
  return parts.join("; ");
}

/** Header name: report-only first, enforcing once the reports are clean. */
export function cspHeaderName(reportOnly: boolean) {
  return reportOnly ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy";
}
