# CJ photo and CJ order preparation (Team Two)

## Photos
- Product discovery has a saved "Supplier photo permission" note (browser only). With it saved, each candidate with a photo shows "Approve with supplier photo", which sends the note as the image evidence (`imageDecision: licensed`, `expectedImageUrl`). The original supplier photo link stays on the candidate record.
- Products edit has "Use original supplier photo" (matches the approved candidate by full name). Re-editing: upload an edited copy in Product images and paste its link; the original can be put back at any time.
- The note only records permission the owner holds. CJ's written permission is still to be obtained and kept.
- Not built: copying the CJ photo into Zayvi's own storage (would need a server-side fetch route).

## CJ order preparation
- Order detail shows "Prepare CJ order (review only)" when a supplier allocation is pending. It builds the createOrderV2 body (`payType: 3`, create only; `isSandbox` ticked by default) for checking and copying.
- It does not call CJ, never pays and never reads the CJ key. Sending automatically needs a server route plus the CJ key and owner sign-off.
