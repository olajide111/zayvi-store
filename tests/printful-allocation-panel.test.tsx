import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import PrintfulAllocationPanel from "../components/admin/PrintfulAllocationPanel";

const base = { orderId: "11111111-1111-1111-1111-111111111111", allocationId: "22222222-2222-2222-2222-222222222222", onChanged: () => undefined };
const none = { orderId: null, state: null, checkedAt: null, lastError: null, shipments: [] };

test("an unpaid order cannot create a draft and says why", () => {
  const html = renderToStaticMarkup(<PrintfulAllocationPanel {...base} paid={false} printful={none} />);
  assert.match(html, /disabled/);
  assert.match(html, /once Zayvi has confirmed payment/);
});

test("a paid order offers Create Printful draft, and no confirm or charge control exists", () => {
  const html = renderToStaticMarkup(<PrintfulAllocationPanel {...base} paid printful={none} />);
  assert.match(html, /Create Printful draft/);
  assert.doesNotMatch(html, /Confirm|Charge|Pay /);
});

test("a linked draft shows status, last-checked time, split shipments and a failed refresh", () => {
  const html = renderToStaticMarkup(<PrintfulAllocationPanel {...base} paid printful={{
    orderId: 901, state: "partial", checkedAt: "2026-12-11T10:00:00Z", lastError: "Could not refresh from Printful. Showing the last known state.",
    shipments: [
      { shipmentId: 1, carrier: "Royal Mail", trackingNumber: "RM1", trackingUrl: "https://track.example/RM1", status: "shipped", shippedAt: null },
      { shipmentId: 2, carrier: "DPD", trackingNumber: "DPD2", trackingUrl: null, status: "shipped", shippedAt: null },
    ] }} />);
  assert.match(html, /Partly shipped/);
  assert.match(html, /Printful order 901/);
  assert.match(html, /Last checked/);
  assert.match(html, /RM1/);
  assert.match(html, /DPD2/);
  assert.match(html, /last known state/);
  assert.match(html, /Refresh from Printful/);
  assert.doesNotMatch(html, /Create Printful draft/);
});

test("only a linked UK Preview draft has the read-only review action", () => {
  const draft = { ...none, orderId: 901, state: "draft" };
  assert.match(renderToStaticMarkup(<PrintfulAllocationPanel {...base} paid ukPreview printful={draft} />), /Review Printful draft/);
  assert.doesNotMatch(renderToStaticMarkup(<PrintfulAllocationPanel {...base} paid printful={draft} />), /Review Printful draft/);
  assert.doesNotMatch(renderToStaticMarkup(<PrintfulAllocationPanel {...base} paid ukPreview printful={{ ...draft, state: "pending" }} />), /Review Printful draft/);
});
