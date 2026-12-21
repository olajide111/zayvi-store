import { createMerchantSignIn } from "../lib/owner-login";
import {HAMMY_OWNER_LOGIN_CONTEXT} from '../lib/hammy-owner-login-context';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createMerchantRegistrationHandlers,createOwnerAuthHandlers,MERCHANT_REGISTRATION_COOKIE,MERCHANT_REGISTRATION_START,MERCHANT_SESSION_COOKIE,OWNER_BINDING_COOKIE,OWNER_SESSION_COOKIE,type OwnerAuthHttpDependencies} from '../lib/owner-auth-http';
import {createMerchantRegistrationFlow,createOwnerLogin,MERCHANT_REGISTRATION_CALLBACK} from '../lib/owner-login';
import {createEncryptedOwnerLoginAttempts} from '../lib/owner-login-attempts';
import {GET as registrationCallbackRoute} from '../app/api/owner/registration/callback/route';
import {GET as signInCallbackRoute} from '../app/api/merchant/auth/callback/route';
import {getMerchantPreviewRuntime} from '../lib/merchant-preview-runtime-config';
const origin='https://preview.zayvi.store',binding='b'.repeat(43),session='s'.repeat(43);
function fixture(){
 const calls:string[]=[];let revoked=false,denied=false,limited=false;
 const deps:OwnerAuthHttpDependencies={flow:{async begin(){calls.push('begin');return {authorizationUrl:'https://zayvi-preview.auth.eu-west-2.amazoncognito.com/oauth2/authorize?state=public-state',browserBinding:binding,maxAge:600};},async complete(_params,cookie){calls.push('complete');if(cookie!==binding)throw new Error('private detail');return {sessionToken:session,returnTo:'/admin/pilots/hammy'};}},
 sessions:{async load(token){calls.push('load');assert.equal(token,session);return {tenantId:'tenant',storeId:'store',membershipId:'member',issuer:'issuer',subject:'subject',role:'owner',authenticationTime:1,providerSessionId:'provider',providerTokenId:'token',expiresAt:Math.floor(Date.now()/1000)+300};},async revoke(value){calls.push('revoke');if(value)assert.equal(value,session);revoked=true;}},
 async authorise(value){calls.push('authorise');assert.equal(value,session);if(denied||revoked)throw new Error('private detail');},async limit(){calls.push('limit');return !limited;}};
 return {handlers:createOwnerAuthHandlers({origin,enabled:true,context:HAMMY_OWNER_LOGIN_CONTEXT},deps),calls,deny(){denied=true;},limit(){limited=true;}};
}
const post=(path:string,requestOrigin=origin)=>new Request(`${origin}${path}`,{method:'POST',headers:{origin:requestOrigin,cookie:`${OWNER_SESSION_COOKIE}=${session}`}});
test('mounted merchant callbacks are unavailable on Preview and hidden on other deployments', async context => {
  const previousVercel = process.env.VERCEL;
  const previousEnvironment = process.env.VERCEL_ENV;
  context.after(() => {
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
    if (previousEnvironment === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = previousEnvironment;
  });

  process.env.VERCEL = '1';
  for (const [route, path] of [
    [registrationCallbackRoute, MERCHANT_REGISTRATION_CALLBACK],
    [signInCallbackRoute, '/api/merchant/auth/callback'],
  ] as const) {
    process.env.VERCEL_ENV = 'preview';
    const callback = new Request(`${origin}${path}?code=private-code&state=private-state`);
    const preview = await route(callback);
    assert.equal(preview.status, 503);
    assert.equal(preview.headers.get('cache-control'), 'no-store');
    assert.equal(preview.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(preview.headers.get('set-cookie'), null);
    assert.equal(preview.headers.get('location'), null);
    assert.doesNotMatch(await preview.text(), /private-code|private-state/);

    const browser = new Request(callback, { headers: { 'sec-fetch-mode': 'navigate' } });
    const recovery = await route(browser);
    assert.equal(recovery.status, 303);
    assert.equal(recovery.headers.get('location'), origin + '/platform/app/onboarding?error=merchant_unavailable');
    assert.equal(recovery.headers.get('cache-control'), 'no-store');
    assert.equal(recovery.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(recovery.headers.get('set-cookie'), null);
    assert.equal(await recovery.text(), '');
    assert.equal((await route(new Request(`https://example.com${path}`))).status, 404);

    process.env.VERCEL_ENV = 'production';
    assert.equal((await route(callback)).status, 404);
    assert.equal((await route(browser)).status, 404);
  }
});
test('merchant Preview requires explicit activation and four distinct configured keys', () => {
  const config = {
    VERCEL: '1', VERCEL_ENV: 'preview', ZAYVI_MERCHANT_PREVIEW_ENABLED: 'true',
    ZAYVI_MERCHANT_ATTEMPT_KEY: '11'.repeat(32), ZAYVI_MERCHANT_PROOF_KEY: '22'.repeat(32),
    ZAYVI_MERCHANT_LIMITER_KEY: '33'.repeat(32), ZAYVI_MERCHANT_TOKEN_KEY: '44'.repeat(32),
  };
  assert.equal(getMerchantPreviewRuntime({...config, VERCEL_ENV: 'production'}), undefined);
  assert.equal(getMerchantPreviewRuntime({...config, ZAYVI_MERCHANT_PREVIEW_ENABLED: undefined}), undefined);
  assert.equal(getMerchantPreviewRuntime({...config, ZAYVI_MERCHANT_TOKEN_KEY: 'invalid'}), undefined);
  assert.equal(getMerchantPreviewRuntime({...config, ZAYVI_MERCHANT_TOKEN_KEY: config.ZAYVI_MERCHANT_ATTEMPT_KEY}), undefined);
  assert(getMerchantPreviewRuntime(config));
});
test('owner HTTP is disabled unless explicitly configured',async()=>{
 const handlers=createOwnerAuthHandlers({origin,context:HAMMY_OWNER_LOGIN_CONTEXT});const response=await handlers.start(post('/api/owner/auth/start'));assert.equal(response.status,503);assert.equal(response.headers.get('cache-control'),'no-store');assert(!response.headers.has('set-cookie'));
});
test('start uses a secure host-only binding cookie and never puts the binding in JSON',async()=>{
 const f=fixture(),response=await f.handlers.start(post('/api/owner/auth/start'));assert.equal(response.status,303);assert.match(response.headers.get('set-cookie')!,/HttpOnly; Secure; SameSite=Lax/);assert.match(response.headers.get('set-cookie')!,/Path=\/; Max-Age=600/);assert(!response.headers.get('set-cookie')!.includes('Domain='));assert(!response.headers.get('location')!.includes(binding));assert.equal(await response.text(),'');
});
test('cross-origin POSTs and rate-limited requests have no authentication side effects',async()=>{
 const f=fixture();assert.equal((await f.handlers.start(post('/api/owner/auth/start','https://attacker.example'))).status,403);assert(!f.calls.includes('begin'));f.limit();assert.equal((await f.handlers.start(post('/api/owner/auth/start'))).status,429);assert(!f.calls.includes('begin'));
});
test('callback clears the binding and returns an opaque secure cookie after server completion',async()=>{
 const f=fixture(),request=new Request(`${origin}/api/owner/auth/callback?code=code&state=state`,{headers:{cookie:`${OWNER_BINDING_COOKIE}=${binding}`}}),response=await f.handlers.callback(request);
 assert.equal(response.status,303);assert.equal(response.headers.get('location'),`${origin}/admin/pilots/hammy`);const cookies=response.headers.get('set-cookie')!;assert(cookies.includes(`${OWNER_BINDING_COOKIE}=;`));assert(cookies.includes(`${OWNER_SESSION_COOKIE}=${session};`));assert.equal(response.headers.get('referrer-policy'),'no-referrer');assert.deepEqual(f.calls,['limit','complete','load']);
});
test('callback failures and duplicate binding cookies cannot set an owner session',async()=>{
 const f=fixture(),request=new Request(`${origin}/api/owner/auth/callback?error=private`,{headers:{cookie:`${OWNER_BINDING_COOKIE}=${binding};${OWNER_BINDING_COOKIE}=${binding}`}}),response=await f.handlers.callback(request);assert.equal(response.headers.get('location'),`${origin}/owner/sign-in?error=sign_in_failed`);assert(!response.headers.get('set-cookie')!.includes(OWNER_SESSION_COOKIE));assert(!(await response.text()).includes('private'));
});
test('status requires current server authorisation and exposes no owner details',async()=>{
 const f=fixture(),request=()=>new Request(`${origin}/api/owner/auth/status`,{headers:{cookie:`${OWNER_SESSION_COOKIE}=${session}`}});const ok=await f.handlers.status(request());assert.deepEqual(await ok.json(),{authenticated:true});f.deny();assert.equal((await f.handlers.status(request())).status,401);assert(f.calls.includes('authorise'));
});
test('logout requires same-origin POST, revokes first and clears both cookies',async()=>{
 const f=fixture();assert.equal((await f.handlers.logout(new Request(`${origin}/api/owner/auth/logout`))).status,405);assert(!f.calls.includes('revoke'));const response=await f.handlers.logout(post('/api/owner/auth/logout'));assert.equal(response.status,204);assert(f.calls.includes('revoke'));assert(response.headers.get('set-cookie')!.includes(`${OWNER_SESSION_COOKIE}=;`));assert(response.headers.get('set-cookie')!.includes(`${OWNER_BINDING_COOKIE}=;`));
});

test("merchant signup retains store name only in the encrypted, one-use attempt and issues a scoped session", async () => {
  const rows = new Map<string, string>();
  const attempts = createEncryptedOwnerLoginAttempts({
    async create(state, browser, payload) { rows.set(state + browser, payload); },
    async consume(state, browser) {
      const key = state + browser, payload = rows.get(key) ?? null;
      rows.delete(key);
      return payload;
    },
  }, new Uint8Array(32).fill(7));
  const context = { key: "merchant-registration", defaultPath: "/platform/app/onboarding", allowedPaths: ["/platform/app/onboarding"] };
  const config = { context, appOrigin: origin, domainPrefix: "zayvi-preview", clientId: "test123", scopes: ["openid", "email", "zayvi/store.access"] };
  const names: string[] = [];
  let exchanges = 0;
  const fetcher = (async (_url, init) => {
    exchanges++;
    assert.equal((init?.body as URLSearchParams).get("redirect_uri"), origin + MERCHANT_REGISTRATION_CALLBACK);
    return Response.json({ access_token: "access", id_token: "identity", token_type: "Bearer", expires_in: 600 });
  }) as typeof fetch;
  const flow = createMerchantRegistrationFlow(config, {
    attempts, fetcher,
    async finishVerifiedRegistration(tokens, nonce, name) {
      assert.equal(tokens.idToken, "identity");
      assert.match(nonce, /^[A-Za-z0-9_-]{43}$/);
      names.push(name);
      return { sessionToken: session };
    },
  });
  const disabled = createMerchantRegistrationHandlers({ origin, context });
  const startRequest = (body: string, requestOrigin = origin) => new Request(origin + MERCHANT_REGISTRATION_START, {
    method: "POST",
    headers: { origin: requestOrigin, "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  assert.equal((await disabled.start(startRequest("storeName=My+Shop"))).status, 503);
  const handlers = createMerchantRegistrationHandlers({ origin, context, enabled: true }, {
    flow,
    sessions: {
      async load(token) {
        assert.equal(token, session);
        return { tenantId: "new-tenant", storeId: "new-store", membershipId: "new-member", issuer: "issuer", subject: "new-owner",
          role: "owner", authenticationTime: 1, providerSessionId: "provider", providerTokenId: "token", expiresAt: Math.floor(Date.now()/1000)+300 };
      },
      async revoke() {},
    },
    async authorise() {},
    async limit() { return true; },
  });
  assert.equal((await handlers.start(startRequest("storeName=My+Shop", "https://other.example"))).status, 403);
  for (const invalid of ["storeName=", "storeName=one&storeName=two", "storeName=one&returnTo=%2Fadmin", "storeName=one&mode=unknown", "storeName=one&mode=resume&mode=resume", "storeName=" + "x".repeat(1100)]) {
    assert.equal((await handlers.start(startRequest(invalid))).status, 400);
  }
  assert.equal(rows.size, 0);

  const started = await handlers.start(startRequest("storeName=+My+Shop+"));
  assert.equal(started.status, 303);
  const signup = new URL(started.headers.get("location")!);
  assert.equal(signup.pathname, "/signup");
  assert.equal(signup.searchParams.get("redirect_uri"), origin + MERCHANT_REGISTRATION_CALLBACK);
  assert.equal(signup.searchParams.get("code_challenge_method"), "S256");
  assert(!signup.toString().includes("Shop"));
  assert.equal(rows.size, 1);
  assert(![...rows.values()][0].includes("My Shop"));
  const registrationCookie = started.headers.get("set-cookie")!.split(";")[0];
  assert.match(registrationCookie, new RegExp("^" + MERCHANT_REGISTRATION_COOKIE + "="));
  const callbackUrl = new URL(origin + MERCHANT_REGISTRATION_CALLBACK);
  callbackUrl.search = new URLSearchParams({ code: "one-use-code", state: signup.searchParams.get("state")!, storeName: "Wrong Shop" }).toString();

  const wrongBrowser = await handlers.callback(new Request(callbackUrl, { headers: { cookie: registrationCookie.replace(MERCHANT_REGISTRATION_COOKIE, OWNER_BINDING_COOKIE) } }));
  assert.equal(exchanges, 0);
  assert(!wrongBrowser.headers.get("set-cookie")!.includes(MERCHANT_SESSION_COOKIE));
  assert.equal(rows.size, 1);

  const callback = () => new Request(callbackUrl, { headers: { cookie: registrationCookie } });
  const success = await handlers.callback(callback());
  assert.equal(success.headers.get("location"), origin + context.defaultPath);
  assert.match(success.headers.get("set-cookie")!, new RegExp(MERCHANT_SESSION_COOKIE + "=" + session));
  assert(!success.headers.get("set-cookie")!.includes(OWNER_SESSION_COOKIE));
  assert.deepEqual(names, ["My Shop"]);

  const replay = await handlers.callback(callback());
  assert.equal(replay.headers.get("location"), origin + "/platform/app/onboarding?error=registration_failed");
  assert(!replay.headers.get("set-cookie")!.includes(MERCHANT_SESSION_COOKIE));
  assert.equal(exchanges, 1);

  const resumed = await handlers.start(startRequest("storeName=My+Shop&mode=resume"));
  assert.equal(resumed.status, 303);
  const resumeUrl = new URL(resumed.headers.get("location")!);
  assert.equal(resumeUrl.pathname, "/oauth2/authorize");
  assert.equal(resumeUrl.searchParams.get("prompt"), "login");
  assert.equal(resumeUrl.searchParams.get("acr_values"), "urn:cognito:loa:4");
  assert.equal(resumeUrl.searchParams.get("redirect_uri"), origin + MERCHANT_REGISTRATION_CALLBACK);
  assert.equal(resumeUrl.searchParams.get("code_challenge_method"), "S256");
  assert(!resumeUrl.searchParams.has("storeName"));

  // Even with matching context, a regular sign-in cannot complete a signup attempt.
  const direct = await flow.begin("Another Shop");
  const signInDependencies = { attempts, fetcher, async finishVerifiedSignIn() { throw new Error("Unexpected sign-in"); } };
  const merchant = createMerchantSignIn(config, signInDependencies);
  const merchantUrl = new URL((await merchant.begin()).authorizationUrl);
  assert.equal(merchantUrl.searchParams.get("prompt"), "login");
  assert.equal(merchantUrl.searchParams.has("acr_values"), false);
  assert.equal(merchantUrl.searchParams.get("redirect_uri"), origin + "/api/merchant/auth/callback");
  const branded = createMerchantSignIn({...config,useBrandedMerchantLogin:true}, signInDependencies);
  const brandedUrl = new URL((await branded.begin()).authorizationUrl);
  assert.equal(brandedUrl.origin, "https://login-preview.zayvi.store");
  assert.equal(brandedUrl.searchParams.get("redirect_uri"), origin + "/api/merchant/auth/callback");
  const owner = createOwnerLogin({...config,useBrandedMerchantLogin:true}, signInDependencies);
  assert.equal(new URL((await owner.begin()).authorizationUrl).searchParams.has("prompt"), false);
  await assert.rejects(owner.complete(new URLSearchParams({ code: "code", state: new URL(direct.authorizationUrl).searchParams.get("state")! }), direct.browserBinding));
  assert.equal(exchanges, 1);
});
