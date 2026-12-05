# CJ photo and CJ order preparation (Team Two)

## Photos
- Product discovery has a saved "Supplier photo permission" note (browser only). With it saved, each candidate with a photo shows "Approve with supplier photo", which sends the note as the image evidence (`imageDecision: licensed`, `expectedImageUrl`). The original supplier photo link stays on the candidate record.
- Products edit has "Use original supplier photo" (matches the approved candidate by full name). Re-editing: upload an edited copy in Product images and paste its link; the original can be put back at any time.
- The note only records permission the owner holds. CJ's written permission is still to be obtained and kept.
- "Use supplier photo" now copies the CJ photo into Zayvi storage (POST /api/admin/product-images/from-supplier, CJ hosts only, 5 MB, admin session) because the catalogue only keeps images it hosts. The result is Zayvi's own copy that can be replaced later.

## CJ order preparation
- Order detail shows "Prepare CJ order (review only)" when a supplier allocation is pending. It builds the createOrderV2 body (`payType: 3`, create only; `isSandbox` ticked by default) for checking and copying.
- It does not call CJ, never pays and never reads the CJ key. Sending automatically needs a server route plus the CJ key and owner sign-off.

## Product feed
- Admin → Products → "Download product feed (UK)" downloads a Google Merchant Center style XML (also accepted by Meta and TikTok catalogues). It lists only live, published, in-stock products with an https photo, built from a fixed allow-list (no cost, supplier, ratings or sales claims).
- A public copy at /feeds/products?market=GB stays off (404) until production search indexing is switched on by the owner, the same rule as the sitemap.
- Merchant accounts still need shipping and returns set in their own settings. Not done: Nigeria download link (route supports market=NG).
