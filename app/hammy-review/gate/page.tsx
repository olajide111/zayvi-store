import { hammyReviewCode } from "@/lib/hammy-review-access";

export const dynamic = "force-dynamic";

const messages: Record<string, string> = {
  wrong: "That access code isn't right. Check it with Ola and try again.",
  locked: "Too many attempts. Please wait a while and try again.",
  unavailable: "This review store isn't open yet.",
};

export default async function HammyReviewGate({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const notice = hammyReviewCode() ? (error ? messages[error] : undefined) : messages.unavailable;
  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#f7f8fb", padding: "24px" }}>
      <form method="post" action="/access" style={{ width: "100%", maxWidth: 380, background: "#fff", border: "1px solid #dfe3ee", borderRadius: 16, padding: 28 }}>
        <p style={{ fontWeight: 800, letterSpacing: "-0.02em", fontSize: 26, margin: 0, color: "#171b29" }}>HAMMY <span style={{ fontWeight: 400, fontSize: 13, letterSpacing: "0.2em" }}>STORE</span></p>
        <h1 style={{ fontSize: 18, margin: "18px 0 6px", color: "#171b29" }}>Private review</h1>
        <p style={{ fontSize: 14, color: "#4a5163", margin: "0 0 16px" }}>Enter the access code you were given to view the preview store. Checkout is not available.</p>
        {notice && <p role="alert" style={{ fontSize: 14, color: "#9b1c1c", margin: "0 0 12px" }}>{notice}</p>}
        <label htmlFor="code" style={{ display: "block", fontSize: 14, marginBottom: 6, color: "#171b29" }}>Access code</label>
        <input id="code" name="code" type="password" autoComplete="off" required minLength={6} maxLength={200} style={{ width: "100%", boxSizing: "border-box", minHeight: 44, padding: "0 12px", fontSize: 16, border: "1px solid #aab1c3", borderRadius: 10 }} />
        <button type="submit" disabled={!hammyReviewCode()} style={{ marginTop: 16, width: "100%", minHeight: 46, border: 0, borderRadius: 10, background: "#171b29", color: "#fff", fontSize: 16, cursor: "pointer" }}>Open the store</button>
      </form>
    </main>
  );
}
