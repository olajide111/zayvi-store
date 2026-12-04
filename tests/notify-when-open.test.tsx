import React from "react";
import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";

import NotifyWhenOpen from "../components/NotifyWhenOpen";

test("the sign-up form is labelled, asks for explicit consent and starts disabled", () => {
  const html = renderToStaticMarkup(<NotifyWhenOpen market="GB" />);
  assert.match(html, /Tell me when it opens/);
  assert.match(html, /<span class="font-medium">Email address<\/span>/);
  assert.match(html, /type="email"/);
  assert.match(html, /type="checkbox"/);
  assert.match(html, /Yes, email me once when ordering opens/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Notify me<\/button>/);
  assert.match(html, /aria-hidden="true"/); // honeypot hidden from assistive technology
});
