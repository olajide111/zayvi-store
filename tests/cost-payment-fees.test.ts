import assert from "node:assert/strict";
import test from "node:test";
import { calculatePaymentFee, monthlyPaymentFees, PAYMENT_PROVIDER_TEMPLATES } from "../lib/cost/payment-fees";

test("fee is percent of amount plus a flat fee, rounded to pence", () => {
  const r = calculatePaymentFee(50, { percent: 2, fixed: 0.3 });
  assert.equal(r.fee, 1.3);
  assert.equal(r.net, 48.7);
  assert.equal(r.complete, true);
});

test("cap and cross-border extra apply", () => {
  assert.equal(calculatePaymentFee(200000, { percent: 1.5, fixed: 100, cap: 2000 }).fee, 2000);
  assert.equal(calculatePaymentFee(100, { percent: 2, fixed: 0, crossBorderPercent: 1 }, { crossBorder: true }).fee, 3);
});

test("blank (owner to fill) rates are reported, never silently treated as free", () => {
  const r = calculatePaymentFee(100, { percent: null, fixed: 0.2 });
  assert.equal(r.complete, false);
  assert.deepEqual(r.missing, ["percent"]);
  for (const provider of Object.values(PAYMENT_PROVIDER_TEMPLATES)) {
    for (const rate of Object.values(provider.rates)) {
      assert.equal(rate.percent, null);
      assert.equal(rate.fixed, null);
    }
  }
});

test("zero amounts and bad amounts", () => {
  assert.equal(calculatePaymentFee(0, { percent: 2, fixed: 0.3 }).fee, 0);
  assert.throws(() => calculatePaymentFee(-1, { percent: 1, fixed: 0 }));
  assert.throws(() => calculatePaymentFee(Number.NaN, { percent: 1, fixed: 0 }));
});

test("monthly fees scale with orders and cross-border share", () => {
  const rate = { percent: 2, fixed: 0, crossBorderPercent: 2 };
  assert.equal(monthlyPaymentFees(10, 100, rate).total, 20);
  assert.equal(monthlyPaymentFees(10, 100, rate, { crossBorderShare: 0.5 }).total, 30);
});
