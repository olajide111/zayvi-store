import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import HammyShop from "../components/pilots/HammyShop";
import { HAMMY_PRODUCT_VIDEOS, hammyProductVideo } from "../lib/hammy-product-videos";

test("only https TikTok links are accepted", () => {
  const ok = "https://www.tiktok.com/@ola/video/123";
  assert.equal(hammyProductVideo("a", { a: ok }), ok);
  for (const bad of ["http://www.tiktok.com/@ola/video/1", "https://evil.example/tiktok.com", "https://tiktok.com.evil.example/x", "javascript:alert(1)", "https://user:pw@www.tiktok.com/x", "not a url", ""]) {
    assert.equal(hammyProductVideo("a", { a: bad }), undefined, bad);
  }
  assert.equal(hammyProductVideo("missing", {}), undefined);
});

test("a product shows the watch link only when it has a video, and none by default", () => {
  assert.deepEqual(Object.keys(HAMMY_PRODUCT_VIDEOS), []);
  const html = renderToStaticMarkup(<HammyShop route={{ view: "product", product: "hammy-print-steady-always-cap" }} />);
  assert.doesNotMatch(html, /Watch it worn on TikTok/);
});
