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

## CJ order status and tracking (read only)

On an order with supplier items still waiting to be dispatched, Admin > Orders > the order shows **Check the CJ order and get tracking**.

1. Place and pay the order in your CJ account (Zayvi does not place or pay CJ orders).
2. Type CJ's order number and press **Check at CJ**. Zayvi asks CJ for that one order (`GET shopping/order/getOrderDetail`) and shows the status, carrier, tracking number and tracking link. The number is remembered in this browser only, as a convenience.
3. When CJ says SHIPPED (or DELIVERED) and gives a tracking number, **Fill the dispatch form below** puts the carrier and tracking number into the existing dispatch form. **Nothing is recorded until you press the dispatch button yourself.** The record is the existing dispatch record (carrier and tracking number per shipment), so no backend change was needed.

Safety: the lookup is read only (no create, no pay, no change at CJ), needs the admin session, returns only the status fields (never the key or token), accepts only a short plain order number, and shows tracking links only if they are https without credentials. CJ allows one call a second, so the lookup waits a moment between the token and the order call.

Status words from CJ: CREATED, IN_CART, UNPAID, UNSHIPPED (PENDING or PROCESSING), SHIPPED, DELIVERED, CANCELLED. Anything else is shown as "CJ status: WORD".

Not built (needs Team One or your sign-off): Zayvi placing or paying the CJ order, and CJ telling Zayvi automatically when it ships (needs a webhook and a backend field).

## CJ cost and stock check (read only)

Products page > "Check CJ cost and stock". For each live UK product that came from CJ, it asks CJ for today's price and stock (`GET product/query?pid=`, one call per second, up to 40 products a run) and compares them with the cost saved at import.

- It flags a cost rise of 5% or more, a margin below the owner's minimum (default 15%, remembered in the browser), a loss at today's cost, no stock, low stock (under 10) and a product CJ no longer lists as on sale (`status` other than "3").
- Margins use the UK Cost settings saved in the browser, including the US dollar rate. If that rate differs from the one used at import, part of a cost change is only the rate moving.
- It changes no price, publishes nothing and orders nothing. To act, edit the product's price in Products.
- The link from a live product to its CJ product comes from the approved candidate (`approvedProductId`, `externalProductId`), so no backend change is needed. Only candidates whose supplier name contains "CJ" and whose market is GB are checked.
- CJ stock here is the total across warehouses. Per-country stock is returned by the route but not yet shown.
- Not yet done: a scheduled run, and an automatic price change. Both need the owner's decision.
