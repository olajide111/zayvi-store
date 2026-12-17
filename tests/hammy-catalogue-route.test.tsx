import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import HammyMerchantCataloguePage from "../app/platform/app/workspace/catalogue/hammy/page";
import { hammyMerchantCataloguePath } from "../lib/hammy-merchant-catalogue";
import { merchantWorkspaceSignIn } from "../lib/merchant-workspace-resume";
import { catalogueReads, setTestMerchant } from "./fixtures/hammy-catalogue-request";

test("an Ola merchant following an old Hammy link returns directly to their catalogue", async () => {
  setTestMerchant("ola");

  await assert.rejects(HammyMerchantCataloguePage(), {
    digest: "NEXT_REDIRECT;replace;/platform/app/workspace/catalogue;307;",
  });
  assert.equal(catalogueReads, 0);
});

test("a signed-out or expired merchant sees the standard sign-in before resuming the link", async () => {
  for (const state of ["guest", "expired"] as const) {
    setTestMerchant(state);

    await assert.rejects(HammyMerchantCataloguePage(), {
      digest: `NEXT_REDIRECT;replace;${merchantWorkspaceSignIn(hammyMerchantCataloguePath)};307;`,
    });
    assert.equal(catalogueReads, 0);
  }
});

test("the Hammy merchant can open their existing listings", async () => {
  setTestMerchant("hammy");

  const markup = renderToStaticMarkup(await HammyMerchantCataloguePage());

  assert.match(markup, /Hammy catalogue/);
  assert.match(markup, /Sample UK listing/);
  assert.equal(catalogueReads, 1);
});
