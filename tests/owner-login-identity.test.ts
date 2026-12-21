import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {generateKeyPair,exportJWK,createLocalJWKSet,decodeJwt,SignJWT,type JWTPayload} from 'jose';
import {createMerchantRegistrationIdentityVerifier,createOwnerLoginIdentityVerifier} from '../lib/owner-identity';
import {createMerchantRegistrationCompletion} from '../lib/merchant-registration-completion';
import type {OwnerSessionRecord} from '../lib/owner-login-completion';
import {createPrivateMerchantLoginDispatcher,createPrivateMerchantRegistrationDispatcher,type MerchantRegistrationRequest} from '../lib/merchant-registration-rpc';
import {createPreviewMerchantRegistrationRuntime} from '../lib/merchant-registration-runtime';
import {createOwnerAttemptDispatcher} from '../lib/owner-attempt-rpc';
import {MERCHANT_REGISTRATION_START,MERCHANT_REGISTRATION_COOKIE,MERCHANT_SESSION_COOKIE,MERCHANT_SIGN_IN_BINDING_COOKIE,MERCHANT_SIGN_IN_START,MERCHANT_SIGN_IN_STATUS,MERCHANT_SIGN_IN_LOGOUT,OWNER_SESSION_COOKIE} from '../lib/owner-auth-http';
import {MERCHANT_REGISTRATION_CALLBACK,MERCHANT_SIGN_IN_CALLBACK} from '../lib/owner-login';
import {createCognitoCurrentSessionAssurance,createCognitoLoginAssurance} from '../lib/cognito-login-assurance';
const config={userPoolId:'eu-west-2_TestPool',clientId:'client123',requiredScopes:['zayvi/store.access']};
const issuer='https://cognito-idp.eu-west-2.amazonaws.com/eu-west-2_TestPool',subject='11111111-1111-1111-1111-111111111111',nonce='n'.repeat(43);
const accessKeys=await generateKeyPair('RS256'),idKeys=await generateKeyPair('RS256'),foreignKeys=await generateKeyPair('RS256');
const resolver=createLocalJWKSet({keys:[{...await exportJWK(accessKeys.publicKey),kid:'access',alg:'RS256'},{...await exportJWK(idKeys.publicKey),kid:'id',alg:'RS256'}]});
async function tokens(idOverrides:JWTPayload={},accessOverrides:JWTPayload={},foreign=false){
 const now=Math.floor(Date.now()/1000),common={iss:issuer,sub:subject,iat:now,auth_time:now-10,origin_jti:'session-1'};
 const accessToken=await new SignJWT({...common,exp:now+900,token_use:'access',client_id:config.clientId,scope:'zayvi/store.access',username:'user',jti:'access-jti',...accessOverrides}).setProtectedHeader({alg:'RS256',kid:'access'}).sign(accessKeys.privateKey);
 const at_hash=createHash('sha256').update(accessToken).digest().subarray(0,16).toString('base64url');
 const idToken=await new SignJWT({...common,exp:now+600,token_use:'id',aud:config.clientId,nonce,jti:'id-jti',at_hash,...idOverrides}).setProtectedHeader({alg:'RS256',kid:'id'}).sign(foreign?foreignKeys.privateKey:idKeys.privateKey);
 return {accessToken,idToken,expiresIn:900};
}
test('different trusted signing keys are supported and the session expires with the earlier token',async()=>{
 let checks=0;const verify=createOwnerLoginIdentityVerifier(config,async(session,pair)=>{checks++;assert.equal(session.subject,subject);assert(pair.accessToken&&pair.idToken);return {active:true,mfaVerified:true};},resolver);
 const result=await verify(await tokens(),nonce);assert.equal(result.identity.subject,subject);assert.equal(result.identity.mfaVerified,true);assert(result.expiresAt<=Math.floor(Date.now()/1000)+600);assert.equal(checks,1);
});
test('a foreign signature or a mismatched nonce, client, subject or session cannot reach assurance checking',async()=>{
 let checked=false;const verify=createOwnerLoginIdentityVerifier(config,async()=>{checked=true;return {active:true,mfaVerified:true};},resolver);
 for(const overrides of [{nonce:'x'.repeat(43)},{sub:'22222222-2222-2222-2222-222222222222'},{aud:'other-client'},{aud:[config.clientId,'other']},{origin_jti:'other-session'},{auth_time:1},{token_use:'access'},{at_hash:'wrong'},{azp:'other-client'}])await assert.rejects(verify(await tokens(overrides),nonce));
 await assert.rejects(verify(await tokens({}, {},true),nonce));assert.equal(checked,false);
});
test('expired or stale ID tokens and missing nonce do not authenticate a callback',async()=>{
 const verify=createOwnerLoginIdentityVerifier(config,async()=>({active:true,mfaVerified:true}),resolver),now=Math.floor(Date.now()/1000);
 for(const override of [{exp:now-30},{iat:now-4000,exp:now+20},{nonce:null}])await assert.rejects(verify(await tokens(override as JWTPayload),nonce));
 await assert.rejects(verify(await tokens(),'short'));
});
test('MFA-looking token claims cannot replace trusted active-session assurance',async()=>{
 for(const assurance of [{active:false,mfaVerified:true},{active:true,mfaVerified:false}]){
  const verify=createOwnerLoginIdentityVerifier(config,async()=>assurance,resolver);await assert.rejects(verify(await tokens({amr:['mfa'],role:'owner'}),nonce));
 }
});

const verifiedEmail = { email: "merchant@example.test", email_verified: true };

test("managed Cognito authenticator MFA requires matching signed level-four token claims", async () => {
  const levelFour = { acr: "urn:cognito:loa:4", amr: ["pwd", "otp", "mfa"] };
  const assurance = createCognitoLoginAssurance("zayvi-preview", async (_session, _pair, evidence) => ({
    active: true,
    mfaVerified: evidence.authenticatorMfa,
  }), async () => Response.json({ sub: subject }));
  const verify = createMerchantRegistrationIdentityVerifier(config, assurance, resolver);

  for (const claims of [
    {},
    { ...levelFour, acr: "urn:cognito:loa:1" },
    { ...levelFour, amr: ["pwd", "email_otp", "mfa"] },
    { ...levelFour, amr: ["pwd", "otp", "mfa", "fed"] },
  ]) {
    await assert.rejects(verify(await tokens({ ...verifiedEmail, ...claims }, levelFour), nonce));
    await assert.rejects(verify(await tokens({ ...verifiedEmail, ...levelFour }, claims), nonce));
  }
  await assert.rejects(verify(await tokens({ ...verifiedEmail, ...levelFour }, levelFour, true), nonce));
  assert.equal((await verify(await tokens({ ...verifiedEmail, ...levelFour }, levelFour), nonce)).identity.mfaVerified, true);
});

test("only a signed, verified email from the matched ID token can register", async () => {
  let assuranceChecks = 0;
  const verify = createMerchantRegistrationIdentityVerifier(config, async () => {
    assuranceChecks++;
    return { active: true, mfaVerified: true };
  }, resolver);

  for (const claims of [{}, { ...verifiedEmail, email_verified: false },
    { ...verifiedEmail, email_verified: "true" }, { ...verifiedEmail, email: "invalid" }]) {
    await assert.rejects(verify(await tokens(claims, verifiedEmail), nonce));
  }
  await assert.rejects(verify(await tokens(verifiedEmail, {}, true), nonce));
  assert.equal(assuranceChecks, 0);

  const identity = await verify(await tokens(verifiedEmail), nonce);
  assert.equal(identity.email, verifiedEmail.email);
  assert.equal(identity.identity.subject, subject);
  assert.equal(assuranceChecks, 1);
});

test("merchant callback checks Cognito token activity and separate MFA before allowing registration", async () => {
  const pair = await tokens(verifiedEmail);
  let mfaVerified = false;
  let mfaChecks = 0;
  let calls = 0;
  let reply = () => Response.json({ sub: subject, amr: ["mfa"] });
  const assurance = createCognitoLoginAssurance("zayvi-preview", async () => {
    mfaChecks++;
    return { active: true, mfaVerified };
  }, async (url, request) => {
    calls++;
    assert.equal(url, "https://zayvi-preview.auth.eu-west-2.amazoncognito.com/oauth2/userInfo");
    assert.equal(request?.redirect, "error");
    assert.equal(request?.cache, "no-store");
    assert.equal(new Headers(request?.headers).get("Authorization"), "Bearer " + pair.accessToken);
    return reply();
  });

  const verify = createMerchantRegistrationIdentityVerifier(config, assurance, resolver);
  await assert.rejects(verify(pair, "x".repeat(43)));
  assert.equal(calls, 0);
  await assert.rejects(verify(pair, nonce));
  assert.equal(mfaChecks, 1);

  mfaVerified = true;
  assert.equal((await verify(pair, nonce)).identity.subject, subject);
  assert.equal(mfaChecks, 2);

  for (const unavailable of [
    () => Response.json({ error: "invalid_token" }, { status: 401 }),
    () => new Response(null, { status: 503 }),
    () => Response.json({ sub: "wrong-user" }),
    () => new Response("{"),
    () => Response.json({ sub: subject, data: "x".repeat(16_384) }),
    () => { throw new Error("provider timeout"); },
  ]) {
    reply = unavailable;
    await assert.rejects(verify(pair, nonce));
  }
  assert.equal(mfaChecks, 2);
});

test("merchant session requires the originally verified active Cognito token with authenticator MFA", async () => {
  const mfa = { acr: "urn:cognito:loa:4", amr: ["pwd", "otp", "mfa"] };
  const pair = await tokens(verifiedEmail, mfa);
  const claims = decodeJwt(pair.accessToken);
  const saved = {
    tenantId: "tenant", storeId: "store", membershipId: "member", issuer, subject, role: "owner",
    providerSessionId: "session-1", providerTokenId: "access-jti",
    authenticationTime: Number(claims.auth_time), expiresAt: Number(claims.exp) - 10,
  };
  const denied = { active: false, mfaVerified: false };
  let loaded: string | null = pair.accessToken;
  let reply = () => Response.json({ sub: subject });
  let checks = 0;
  const verify = createCognitoCurrentSessionAssurance(config, "zayvi-preview", async () => loaded, {
    identityKeys: resolver,
    fetcher: async (url, request) => {
      checks++;
      assert.equal(url, "https://zayvi-preview.auth.eu-west-2.amazoncognito.com/oauth2/userInfo");
      assert.equal(request?.cache, "no-store");
      assert.equal(request?.redirect, "error");
      assert.equal(new Headers(request?.headers).get("authorization"), "Bearer " + pair.accessToken);
      return reply();
    },
  });

  assert.deepEqual(await verify(saved), { active: true, mfaVerified: true });
  for (const mismatch of [
    { subject: "other-subject" }, { issuer: "other-issuer" }, { providerTokenId: "other-token" },
    { providerSessionId: "other-session" }, { authenticationTime: 1 }, { expiresAt: 1 },
    { expiresAt: Number(claims.exp) + 1 },
  ]) assert.deepEqual(await verify({ ...saved, ...mismatch }), denied);
  loaded = (await tokens(verifiedEmail)).accessToken;
  assert.deepEqual(await verify(saved), denied);
  loaded = null;
  assert.deepEqual(await verify(saved), denied);
  assert.equal(checks, 1);

  loaded = pair.accessToken;
  for (const failed of [
    () => new Response(null, { status: 401 }),
    () => Response.json({ sub: "other-subject" }),
    () => { throw new Error("provider unavailable"); },
  ]) {
    reply = failed;
    assert.deepEqual(await verify(saved), denied);
  }
  assert.equal(checks, 4);
});

test("registration binds the verified merchant to a draft before committing a session", async () => {
  const tenantId = "11111111-2222-4000-8000-000000000001";
  const storeId = "11111111-2222-4000-8000-000000000002";
  const calls: string[] = [];
  const records: OwnerSessionRecord[] = [];
  let allowMfa = false;
  let rejectCommit = false;

  const finish = createMerchantRegistrationCompletion([
    config,
    async () => ({ active: true, mfaVerified: allowMfa }),
    resolver,
  ], {
    async connect() {
      calls.push("connect");
      return {
        async query(sql, parameters) {
          calls.push("provision");
          assert.match(sql, /zayvi_registration\.create_draft_store\(\$1,\$2,\$3,\$4\)/);
          assert.deepEqual(parameters, [issuer, subject, verifiedEmail.email, "New Store"]);
          return { rows: [{ tenant_id: tenantId, store_id: storeId }] };
        },
        release() { calls.push("release"); },
      };
    },
  }, {
    membershipDirectory: {
      async findMemberships(identity) {
        assert.equal(identity.subject, subject);
        return [{ tenantId, tenantName: "New Store", tenantStatus: "active", membershipId: "membership", membershipStatus: "active", role: "owner" }];
      },
      async isMembershipActive() { return true; },
    },
    transactions: {
      async withTenantTransaction(tenant, work) {
        assert.equal(tenant, tenantId);
        const result = await work();
        if (rejectCommit) throw new Error("session transaction commit failed");
        calls.push("commit");
        return result;
      },
    },
    stores: {
      async findStore(tenant, store) {
        assert.deepEqual([tenant, store], [tenantId, storeId]);
        return { id: storeId, tenantId, status: "draft" };
      },
    },
    async writeSession(context, record) {
      calls.push("session");
      assert.equal(context.store.id, storeId);
      records.push(record);
    },
  });

  const pair = await tokens(verifiedEmail);
  await assert.rejects(finish(pair, nonce, "New Store"));
  assert.deepEqual(calls, []);
  allowMfa = true;
  await assert.rejects(finish(pair, nonce, " "));
  assert.deepEqual(calls, []);

  rejectCommit = true;
  await assert.rejects(finish(pair, nonce, "New Store"));
  assert.deepEqual(calls, ["connect", "provision", "release", "session"]);
  calls.length = 0;

  rejectCommit = false;
  const result = await finish(pair, nonce, " New Store ");
  assert.deepEqual([result.tenantId, result.storeId], [tenantId, storeId]);
  assert.deepEqual(calls, ["connect", "provision", "release", "session", "commit"]);
  assert.equal(records.at(-1)?.sessionHash, createHash("sha256").update(result.sessionToken).digest("hex"));
  assert.notEqual(records.at(-1)?.sessionHash, result.sessionToken);
});

test("Preview signup connects the hosted callback to a dedicated signed private registration request", async () => {
  const origin = "https://preview.zayvi.store";
  const provider = { deployment: "preview", providerIssuer: issuer };
  const keys = {
    attemptEncryption: new Uint8Array(32).fill(11),
    registrationProof: new Uint8Array(32).fill(12),
    limiterHash: new Uint8Array(32).fill(13),
  };
  const names = "Private Shop";
  const tenantId = "11111111-2222-4000-8000-000000000001";
  const storeId = "11111111-2222-4000-8000-000000000002";
  let committed: OwnerSessionRecord | undefined;
  let message: MerchantRegistrationRequest | undefined;
  let authNonce = "";
  let failVerification = false;
  const attempts = new Map<string, string>();
  const attemptsDispatcher = createOwnerAttemptDispatcher({
    async create(state, browser, payload) { attempts.set(state + browser, payload); },
    async consume(state, browser) {
      const key = state + browser, value = attempts.get(key) ?? null;
      attempts.delete(key);
      return value;
    },
  });

  const register = createPrivateMerchantRegistrationDispatcher(provider, keys.registrationProof, async (verified, name, record) => {
    assert.equal(name, names);
    assert.equal(verified.email, verifiedEmail.email);
    assert.equal(verified.identity.subject, subject);
    assert.equal(verified.identity.mfaVerified, true);
    if (committed?.sessionHash === record.sessionHash) throw new Error("duplicate session");
    committed = record;
    return { tenantId, storeId };
  });
  let returningSignIns = 0;
  let exchangeRedirect: string | null = null;
  const signIn = createPrivateMerchantLoginDispatcher(provider, keys.registrationProof, async (verified, record) => {
    assert.equal(verified.identity.subject, subject);
    assert.notEqual(record.sessionHash, committed?.sessionHash);
    returningSignIns++;
    committed = record;
  });
  const runtimeConfig = {
    mode: "preview" as const, deployment: "preview", origin, domainPrefix: "zayvi-preview", provider: config,
    context: { key: "merchant-registration", defaultPath: "/platform/app/onboarding", allowedPaths: ["/platform/app/onboarding"] },
  };
  const startRequest = (resume = false) => new Request(origin + MERCHANT_REGISTRATION_START, {
    method: "POST", headers: { origin },
    body: new URLSearchParams({ storeName: names, ...(resume ? { mode: "resume" } : {}) }),
  });
  assert.equal((await createPreviewMerchantRegistrationRuntime({ ...runtimeConfig, deployment: "production" }).start(startRequest())).status, 503);
  const handlers = createPreviewMerchantRegistrationRuntime(runtimeConfig, {
    keys, identityKeys: resolver,
    async verifyLoginAssurance() { return { active: true, mfaVerified: !failVerification }; },
    async identifyConnection() { return "trusted-test-connection"; },
    async invoke(request) {
      if (request.operation === "owner.limit.consume") return { version: 1, ok: true, allowed: true };
      if (request.operation === "merchant.registration.complete") {
        message = request;
        return register(request);
      }
      if (request.operation === "merchant.login.complete") return signIn(request);
      if (request.operation === "merchant.store.summary") {
        return { version: 1, ok: true, store: { id: storeId, name: "New shop", slug: "new-shop", status: "draft" } };
      }
      if (request.operation === "merchant.session.revoke") {
        assert.equal(request.sessionHash, committed?.sessionHash);
        committed = undefined;
        return { version: 1, ok: true };
      }
      if (request.operation === "merchant.session.lookup") {
        if (!committed || request.sessionHash !== committed.sessionHash) return { version: 1, ok: true, session: null };
        return { version: 1, ok: true, session: { tenantId, storeId, membershipId: tenantId, issuer, subject,
          role: "owner", authenticationTime: 1, providerSessionId: committed.providerSessionId,
          providerTokenId: committed.providerTokenId, expiresAt: committed.expiresAt } };
      }
      return attemptsDispatcher(request);
    },
    async verifyCurrentAssurance() { return { active: true, mfaVerified: true }; },
    providerExchange: (async (_url, init) => {
      exchangeRedirect = (init?.body as URLSearchParams).get("redirect_uri");
      const pair = await tokens({ ...verifiedEmail, nonce: authNonce });
      return Response.json({ access_token: pair.accessToken, id_token: pair.idToken, token_type: "Bearer", expires_in: 600 });
    }) as typeof fetch,
  });
  async function start(resume = false) {
    const started = await handlers.start(startRequest(resume));
    assert.equal(started.status, 303);
    const location = new URL(started.headers.get("location")!);
    authNonce = location.searchParams.get("nonce")!;
    const url = new URL(origin + MERCHANT_REGISTRATION_CALLBACK);
    url.search = new URLSearchParams({ code: "example", state: location.searchParams.get("state")! }).toString();
    const cookie = started.headers.get("set-cookie")!.split(";")[0];
    assert.match(cookie, new RegExp("^" + MERCHANT_REGISTRATION_COOKIE + "="));
    return new Request(url, { headers: { cookie } });
  }
  failVerification = true;
  const denied = await handlers.callback(await start());
  assert.equal(denied.headers.get("location"), origin + "/platform/app/onboarding?error=registration_authenticator_required");
  assert(!denied.headers.get("set-cookie")!.includes(MERCHANT_SESSION_COOKIE));
  assert.equal(message, undefined);

  failVerification = false;
  const completed = await handlers.callback(await start(true));
  assert.equal(completed.headers.get("location"), origin + "/platform/app/onboarding");
  assert(completed.headers.get("set-cookie")!.includes(MERCHANT_SESSION_COOKIE));
  assert(message && committed);
  const privateRequest = message as MerchantRegistrationRequest;
  const claims = decodeJwt(privateRequest.proof);
  assert.equal(claims.jti, committed.sessionHash);
  assert.equal(claims.tenant, undefined);
  assert.equal(claims.store, undefined);
  assert.equal(claims.accessToken, undefined);
  assert.equal(claims.idToken, undefined);
  await assert.rejects(register(privateRequest));
  await assert.rejects(createPrivateMerchantRegistrationDispatcher(provider, keys.limiterHash, async () => {
    throw new Error("unexpected writer");
  })(privateRequest));
  await assert.rejects(register({ ...privateRequest, storeId }));

  const startSignIn = (path: string) => new Request(origin + path, { method: "POST", headers: { origin } });
  assert.equal((await handlers.signIn.start(startSignIn(MERCHANT_REGISTRATION_START))).status, 403);
  const started = await handlers.signIn.start(startSignIn(MERCHANT_SIGN_IN_START));
  assert.equal(started.status, 303);
  const signInUrl = new URL(started.headers.get("location")!);
  assert.equal(signInUrl.pathname, "/oauth2/authorize");
  assert.equal(signInUrl.searchParams.get("redirect_uri"), origin + MERCHANT_SIGN_IN_CALLBACK);
  authNonce = signInUrl.searchParams.get("nonce")!;
  const signInCookie = started.headers.get("set-cookie")!.split(";")[0];
  assert.match(signInCookie, new RegExp("^" + MERCHANT_SIGN_IN_BINDING_COOKIE + "="));
  const returningCallback = new URL(origin + MERCHANT_SIGN_IN_CALLBACK);
  returningCallback.search = new URLSearchParams({ code: "returning-code", state: signInUrl.searchParams.get("state")! }).toString();
  const wrongCookie = signInCookie.replace(MERCHANT_SIGN_IN_BINDING_COOKIE, MERCHANT_REGISTRATION_COOKIE);
  const wrongBrowser = await handlers.signIn.callback(new Request(returningCallback, { headers: { cookie: wrongCookie } }));
  assert.equal(wrongBrowser.headers.get("location"), origin + "/platform/app/onboarding?error=merchant_sign_in_failed");
  assert.equal(returningSignIns, 0);

  const signedIn = await handlers.signIn.callback(new Request(returningCallback, { headers: { cookie: signInCookie } }));
  assert.equal(signedIn.headers.get("location"), origin + "/platform/app/workspace");
  assert.equal(exchangeRedirect, origin + MERCHANT_SIGN_IN_CALLBACK);
  assert.equal(returningSignIns, 1);
  const setCookies = signedIn.headers.getSetCookie();
  assert(!setCookies.some(cookie => cookie.startsWith(OWNER_SESSION_COOKIE + "=")));
  const merchantCookie = setCookies.find(cookie => cookie.startsWith(MERCHANT_SESSION_COOKIE + "="))!.split(";")[0];
  const ownerCookie = OWNER_SESSION_COOKIE + "=" + "x".repeat(43);
  const status = (cookie: string) => handlers.signIn.status(new Request(origin + MERCHANT_SIGN_IN_STATUS, { headers: { cookie } }));
  assert.equal((await status(ownerCookie)).status, 401);
  assert.equal((await status(merchantCookie)).status, 200);
  const logout = await handlers.signIn.logout(new Request(origin + MERCHANT_SIGN_IN_LOGOUT, {
    method: "POST", headers: { origin, cookie: merchantCookie + "; " + ownerCookie },
  }));
  assert.equal(logout.status, 204);
  assert(logout.headers.getSetCookie().some(cookie => cookie.startsWith(MERCHANT_SESSION_COOKIE + "=;")));
  assert(!logout.headers.getSetCookie().some(cookie => cookie.startsWith(OWNER_SESSION_COOKIE + "=")));
  assert.equal((await status(merchantCookie)).status, 401);

  const orders = "/platform/app/workspace/orders?view=test";
  const collection = "/platform/app/workspace/preview/collections/travel-luggage?market=GB";
  for (const [resume, expected] of [
    [orders, orders],
    [collection, collection],
    ["/platform/app/workspace/preview?market=NG&shop=collections", "/platform/app/workspace/preview?market=NG&shop=collections"],
    ["/platform/app/workspace/checkout?market=NG&product=c7ba9e17-338a-45ca-9f03-9f47b8d7ebf4",
      "/platform/app/workspace/checkout?market=NG&product=c7ba9e17-338a-45ca-9f03-9f47b8d7ebf4"],
    ["/platform/app/workspace/checkout?market=GB&product=c7ba9e17-338a-45ca-9f03-9f47b8d7ebf4&hammy=1&variant=HAM-TEST1",
      "/platform/app/workspace/checkout?market=GB&product=c7ba9e17-338a-45ca-9f03-9f47b8d7ebf4&hammy=1&variant=HAM-TEST1"],
    ["/platform/app/workspace/checkout?market=GB&redirect=https://other.example", "/platform/app/workspace"],
    ["/platform/app/workspace/checkout?market=GB&squareReturned=1", "/platform/app/workspace"],
    ["//other.example/orders", "/platform/app/workspace"],
    ["/platform/app/workspace/preview/collections/../orders", "/platform/app/workspace"],
  ]) {
    const started = await handlers.signIn.start(startSignIn(
      MERCHANT_SIGN_IN_START + "?" + new URLSearchParams({ resume }),
    ));
    assert.equal(started.status, 303);
    const hosted = new URL(started.headers.get("location")!);
    authNonce = hosted.searchParams.get("nonce")!;
    returningCallback.search = new URLSearchParams({
      code: "returning-code",
      state: hosted.searchParams.get("state")!,
    }).toString();
    const cookie = started.headers.get("set-cookie")!.split(";")[0];
    const resumed = await handlers.signIn.callback(new Request(returningCallback, { headers: { cookie } }));
    assert.equal(resumed.headers.get("location"), origin + expected);
  }

});
