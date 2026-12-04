import assert from "node:assert/strict";
import test from "node:test";
import { computeCostModel, convert, type CostModelInput } from "../lib/cost/model";
import { COST_INPUT_TEMPLATE } from "../lib/cost/template";

// Round, easy numbers. These are TEST figures, not real prices.
function input(over: Partial<CostModelInput> = {}): CostModelInput {
  return {
    gbpPerUsd: 0.5, ngnPerGbp: 2000, totalMonthlyBudgetGbp: null,
    services: [
      { id: "host", label: "Hosting", category: "hosting", scope: "shared", billingCurrency: "USD", fixedMonthly: 40 }, // 20 GBP
      { id: "dom", label: "Domain", category: "domain", scope: "GB", billingCurrency: "GBP", fixedMonthly: 1 },
      { id: "img", label: "Images", category: "image_processing", scope: "shared", billingCurrency: "GBP", fixedMonthly: 0, unitPrice: 0.01, unitsPerOrder: 5 },
      { id: "mail", label: "Email", category: "email", scope: "shared", billingCurrency: "USD", fixedMonthly: 0, unitPrice: 0.002, monthlyUnits: 11000, includedUnits: 1000 }, // 10000*0.002=20 USD = 10 GBP
    ],
    markets: {
      GB: { enabled: true, ordersPerMonth: 100, averageOrderValue: 50, productCostRate: 0.5, otherCostPerOrder: 0, paymentRate: { percent: 2, fixed: 0.3 } },
      NG: { enabled: true, ordersPerMonth: 100, averageOrderValue: 100000, productCostRate: 0.5, otherCostPerOrder: 0, paymentRate: { percent: 1.5, fixed: 100 } },
    },
    ...over,
  };
}

test("currency conversion uses the supplied rates and refuses missing ones", () => {
  const fx = { gbpPerUsd: 0.5, ngnPerGbp: 2000 };
  assert.equal(convert(10, "USD", "GBP", fx), 5);
  assert.equal(convert(1, "GBP", "NGN", fx), 2000);
  assert.equal(convert(1, "USD", "NGN", fx), 1000);
  assert.throws(() => convert(1, "USD", "GBP", { gbpPerUsd: null, ngnPerGbp: 1 }));
});

test("monthly cost per service, with shared costs, per-order costs and included units", () => {
  const r = computeCostModel(input());
  const byId = Object.fromEntries(r.services.map((s) => [s.id, s.monthlyCostGbp]));
  assert.equal(byId.host, 20);
  assert.equal(byId.dom, 1);
  assert.equal(byId.img, 10); // 5 images * 0.01 * 200 orders
  assert.equal(byId.mail, 10);
});

test("per-market cost per order and break-even orders (GBP and NGN)", () => {
  const r = computeCostModel(input());
  const gb = r.markets.GB, ng = r.markets.NG;
  // GB fixed: half of shared (20 + 10 email)/2 = 15, plus domain 1 = 16.
  assert.equal(gb.fixedCostMonthly, 16);
  assert.equal(gb.paymentFeePerOrder, 1.3);
  assert.equal(gb.variableCostPerOrder, 1.35); // 1.3 fee + 0.05 images
  assert.equal(gb.contributionPerOrder, 23.65); // 25 - 1.35
  assert.equal(gb.breakEvenOrdersPerMonth, 1); // ceil(16/23.65)
  assert.equal(gb.currency, "GBP");
  assert.equal(gb.costPerOrder, 1.51); // (16 + 135)/100
  // NG fixed: 15 GBP * 2000 = 30000 NGN. Per order: fee 1600, images 100 NGN.
  assert.equal(ng.currency, "NGN");
  assert.equal(ng.fixedCostMonthly, 30000);
  assert.equal(ng.paymentFeePerOrder, 1600);
  assert.equal(ng.variableCostPerOrder, 1700);
  assert.equal(ng.contributionPerOrder, 48300);
  assert.equal(ng.breakEvenOrdersPerMonth, 1); // ceil(30000/48300)
  assert.equal(ng.aboveBreakEven, true);
});

test("break-even grows with fixed costs and is null when each order loses money", () => {
  const big = input();
  big.services[0].fixedMonthly = 40000; // 20000 GBP shared
  const r = computeCostModel(big);
  assert.equal(r.markets.GB.breakEvenOrdersPerMonth, Math.ceil(10006 / 23.65));
  assert.equal(r.markets.GB.aboveBreakEven, false);
  const losing = input();
  losing.markets.GB.productCostRate = 0.99;
  const l = computeCostModel(losing).markets.GB;
  assert.equal(l.breakEvenOrdersPerMonth, null);
  assert.match(l.breakEvenNote, /loses money/);
});

test("services over budget are flagged, others are not", () => {
  const i = input({ totalMonthlyBudgetGbp: 30 });
  i.services[0].monthlyBudgetGbp = 15; // host costs 20
  i.services[1].monthlyBudgetGbp = 5;  // domain costs 1
  const r = computeCostModel(i);
  assert.deepEqual(r.overBudgetServices, ["host"]);
  assert.equal(r.services[0].overBy, 5);
  assert.equal(r.totalOverBudget, true); // 41 + fees
});

test("blank inputs are listed as missing, never treated as known free prices", () => {
  const r = computeCostModel(COST_INPUT_TEMPLATE);
  assert.equal(r.complete, false);
  for (const expected of ["web-hosting.fixedMonthly", "preview-database.fixedMonthly", "email.fixedMonthly", "GB.averageOrderValue", "NG.paymentRate.percent", "GB.ordersPerMonth"]) {
    assert.ok(r.missingInputs.includes(expected), expected);
  }
  assert.equal(r.totalMonthlyCostGbp, 0);
});

test("a fully filled input is complete, and a disabled market gets no costs", () => {
  const i = input();
  assert.equal(computeCostModel(i).complete, true);
  i.markets.NG.enabled = false;
  const r = computeCostModel(i);
  assert.equal(r.markets.NG.enabled, false);
  assert.equal(r.markets.GB.fixedCostMonthly, 31); // all shared (30) + domain (1)
});
