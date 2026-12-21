import { hammyCatalogueUuid } from "../lib/hammy-catalogue-ids";
import { mappingBySku } from "../lib/hammy-fulfilment-map";
import { isOnMerchantSalesChannel } from "../lib/merchant-first-product";
import { createPrivateSquareStock, createRemoteSquareStock, createPrivateMerchantTestReturn, createRemoteMerchantTestReturn } from "../lib/owner-store-summary-rpc";
import { createPrivateMerchantSquareOrder, createRemoteMerchantSquareOrder } from "../lib/owner-store-summary-rpc";
import { merchantSquareOrderIdentity } from "../lib/merchant-square-order-reference";
import { finishPreviewStock, holdPreviewStock } from "../lib/merchant-preview-stock-db";
import { createPrivatePreviewStockSweep, createRemotePreviewStockSweep } from "../lib/merchant-preview-stock-sweep";
import { createPrivateMerchantSourcing, createRemoteMerchantSourcing } from "../lib/owner-store-summary-rpc";
import { createPrivateStaffSourcing, createRemoteStaffSourcing } from "../lib/admin-sourcing-rpc";
import { kredalSellerBinding } from "../lib/kredal-seller-binding";
import { merchantCollections } from "../lib/merchant-preview-collections";
import test from 'node:test';
import { merchantPreviewMenu, parseMerchantPreviewCopy, type MerchantPreviewCopy } from "../lib/merchant-preview-content";
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {decodeJwt,SignJWT} from 'jose';
import {createStoreDatabaseAdapters,type StoreDatabaseClient} from '../lib/store-database';
import {createTenantMembershipDirectory} from '../lib/tenant-membership-directory';
import {createPostgresOwnerSessions,createPostgresOwnerSessionLifecycle} from '../lib/owner-sessions';
import {createOwnerLoginCompletion} from '../lib/owner-login-completion';
import {
 confirmMerchantCheckoutProviderPayment, createPrivateMerchantCheckoutConfirmation,
 createRemoteMerchantCheckoutConfirmation, readMerchantCheckoutPaidEvent,
} from '../lib/merchant-test-checkout-confirmation';
import type { TestCheckoutOrder } from "../lib/merchant-test-checkout";
import {acceptKredalTestPayment} from '../lib/merchant-test-checkout-payment';
import {createPrivateMerchantOrders,createRemoteMerchantOrders,createPrivateMerchantShipment,createRemoteMerchantShipment,createPrivateMerchantSupplierPurchase,createRemoteMerchantSupplierPurchase,createPrivateMerchantContent,createRemoteMerchantContent,createPrivateMerchantTestCheckout,createRemoteMerchantTestCheckout,createPrivateMerchantKredal,createRemoteMerchantKredal,createPrivateMerchantDelivery,createRemoteMerchantDelivery,createPrivateMerchantFirstProduct,createRemoteMerchantFirstProduct,createPrivateOwnerStoreSummary,createRemoteOwnerStoreSummary,OwnerOperationUnavailable,type OwnerSummaryRequest} from '../lib/owner-store-summary-rpc';
const tenantId='11111111-1111-1111-1111-111111111111',storeId='22222222-2222-2222-2222-222222222222',member='33333333-3333-3333-3333-333333333333',subject='44444444-4444-4444-4444-444444444444';
const providerIssuer='https://cognito-idp.eu-west-2.amazonaws.com/eu-west-2_Preview',config={deployment:'preview',providerIssuer,tenantId,storeId};
test('signed private store read checks current PostgreSQL access in the data transaction',async t=>{
 const db=new PGlite();await db.waitReady;
 try{
  await db.exec(readFileSync('database/migrations/0001_multi_tenant_foundation.sql','utf8').replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;',''));
  for(const file of ['0002_storefront_theme_versions.sql','0003_catalogue_market_foundation.sql']){
   await db.exec(readFileSync(`database/migrations/${file}`,'utf8'));
  }
  await db.exec(`CREATE ROLE zayvi_app NOLOGIN NOSUPERUSER NOBYPASSRLS;GRANT USAGE ON SCHEMA public TO zayvi_app;
   GRANT SELECT ON tenants,tenant_memberships,stores,catalogue_product_variants TO zayvi_app;
   GRANT SELECT,INSERT,UPDATE ON catalogue_products,tenant_catalogue_products,tenant_product_markets TO zayvi_app;GRANT UPDATE(id) ON stores TO zayvi_app;
   INSERT INTO tenants(id,name,slug,status) VALUES('${tenantId}','Hammy tenant','hammy','active');
   INSERT INTO tenant_memberships(id,tenant_id,identity_subject,email,role,status) VALUES('${member}','${tenantId}','legacy','owner@example.test','owner','active');
   INSERT INTO stores(id,tenant_id,name,slug) VALUES('${storeId}','${tenantId}','Hammy Store','hammy');`);
  for (const file of ['0024_operations_audit.sql','0029_store_setup.sql']) await db.exec(readFileSync(`database/migrations/${file}`,'utf8'));
  for(const file of ['identity-membership-directory.sql','owner-login-attempts.sql','owner-sessions.sql'])await db.exec(readFileSync(`database/proposals/${file}`,'utf8'));
  await db.query('INSERT INTO zayvi_identity.membership_directory VALUES($1,$2,$3,$4)',[providerIssuer,subject,tenantId,member]);await db.exec('SET ROLE zayvi_app');
  const queries:string[]=[];
  const client:StoreDatabaseClient={async query(sql,values){queries.push(sql);return {rows:(await db.query<Record<string,unknown>>(sql,values)).rows};},release(){}};
  const adapters=createStoreDatabaseAdapters({connect:async()=>client}),directory=createTenantMembershipDirectory({discovery:client,withTenantClient:adapters.withTenantClient});
  const sessions=createPostgresOwnerSessions({lookup:client,withTenantClient:adapters.withTenantClient});
  const finish=createOwnerLoginCompletion(config,{...adapters,membershipDirectory:directory,writeSession:sessions.writeSession,async verifyLoginTokens(){
   const identity={issuer:providerIssuer,subject,mfaVerified:true as const,authenticationTime:Math.floor(Date.now()/1000)-10};
   return {identity,providerSession:{...identity,sessionId:'provider-session',tokenId:'provider-token-id'},expiresAt:Math.floor(Date.now()/1000)+600};
  }});
  const login=async()=>(await finish({accessToken:'fixture-access-token',idToken:'fixture-id-token',expiresIn:600},'nonce')).sessionToken;
  const secret=randomBytes(32),dispatch=createPrivateOwnerStoreSummary(config,secret,{...adapters,membershipDirectory:directory,sessions:createPostgresOwnerSessionLifecycle(client)});
  let calls=0,last:OwnerSummaryRequest|undefined,active=true,mfaVerified=true;
  const remote=createRemoteOwnerStoreSummary(config,secret,{loadSession:sessions.load,verifyCurrentAssurance:async()=>({active,mfaVerified}),async invoke(input){calls++;last=structuredClone(input);return dispatch(input);}});
  const admin=async(sql:string)=>{await db.exec('RESET ROLE');await db.exec(sql);await db.exec('SET ROLE zayvi_app');};
  const scopeLookup={async query(sql:string,params?:unknown[]){
   assert.match(sql,/zayvi_registration\.find_store/);
   assert.deepEqual(params,[providerIssuer,subject]);
   return {rows:[{tenant_id:tenantId,store_id:storeId}]};
  }};
  const sweep=createRemotePreviewStockSweep(secret,subject,createPrivatePreviewStockSweep(secret,providerIssuer,scopeLookup,adapters));
  await t.test('bound store read commits before reply and excludes raw handles, tokens and identity metadata',async()=>{
   const token=await login();queries.length=0;
   const store=await remote(token);assert.deepEqual(store,{id:storeId,name:'Hammy Store',slug:'hammy',status:'draft'});
   assert.equal(queries.at(-1),'COMMIT');const read=queries.findIndex(sql=>sql.startsWith('SELECT id,name,slug,status'));
   assert(read>queries.findIndex(sql=>sql==='BEGIN'));assert(read>queries.findIndex(sql=>sql.includes('session_is_active')));
   const wire=JSON.stringify(last);assert(!wire.includes(token));assert(!wire.includes('fixture-access-token'));assert(!wire.includes('fixture-id-token'));
   assert(!JSON.stringify(store).includes(subject));assert(!JSON.stringify(store).includes(member));
  });
  await t.test('missing current provider assurance never invokes private operation',async()=>{
   const token=await login(),before=calls;active=false;await assert.rejects(remote(token),OwnerOperationUnavailable);active=true;mfaVerified=false;
   await assert.rejects(remote(token),OwnerOperationUnavailable);mfaVerified=true;assert.equal(calls,before);
  });
  await t.test('forged, expired, overlong, cross-store and wrong-operation proofs are rejected before database work',async()=>{
   assert(last);const base=decodeJwt(last.proof),now=Math.floor(Date.now()/1000);
   for(const changes of [{exp:now-1,iat:now-10},{exp:now+60,iat:now},{iat:now+5,exp:now+10},{mfa:false},
    {operation:'orders.refund'},{store:'55555555-5555-5555-5555-555555555555'},{tenant:'55555555-5555-5555-5555-555555555555'},
    {provider_issuer:'https://untrusted.test'},{aud:['urn:zayvi:preview:owner-store','other']},{role:'owner'}]){
    const proof=await new SignJWT({...base,...changes}).setProtectedHeader({alg:'HS256',typ:'zayvi-owner-store-read+jwt'}).sign(secret);
    const before=queries.length;await assert.rejects(dispatch({...last,proof}),OwnerOperationUnavailable);assert.equal(queries.length,before);
   }
   const forged=await new SignJWT(base).setProtectedHeader({alg:'HS256',typ:'zayvi-owner-store-read+jwt'}).sign(randomBytes(32));
   const before=queries.length;await assert.rejects(dispatch({...last,proof:forged}),OwnerOperationUnavailable);
   await assert.rejects(dispatch({...last,sql:'SELECT 1'}),OwnerOperationUnavailable);assert.equal(queries.length,before);
  });
  await t.test('session revocation and changed membership or store state deny an earlier proof',async()=>{
   const token=await login();await remote(token);assert(last);const proof=last;await sessions.revoke(token);await assert.rejects(dispatch(proof),OwnerOperationUnavailable);
   const next=await login();await remote(next);assert(last);const valid=last;
   for(const [change,restore] of [
    ["UPDATE tenant_memberships SET status='removed'","UPDATE tenant_memberships SET status='active'"],
    ["UPDATE tenant_memberships SET role='read_only'","UPDATE tenant_memberships SET role='owner'"],
    ["UPDATE tenant_memberships SET role='supplier_manager'","UPDATE tenant_memberships SET role='owner'"],
    ["UPDATE stores SET status='paused'","UPDATE stores SET status='draft'"],
   ]){await admin(change);queries.length=0;await assert.rejects(dispatch(valid),OwnerOperationUnavailable);assert(!queries.some(sql=>sql.startsWith('SELECT id,name,slug,status')));await admin(restore);}
  });
  await t.test('provider-session substitution and a lost read reply fail closed without retries',async()=>{
   const token=await login();await remote(token);assert(last);const claims=decodeJwt(last.proof);
   const proof=await new SignJWT({...claims,provider_token:'other-token'}).setProtectedHeader({alg:'HS256',typ:'zayvi-owner-store-read+jwt'}).sign(secret);
   await assert.rejects(dispatch({...last,proof}),OwnerOperationUnavailable);
   let attempts=0;const lost=createRemoteOwnerStoreSummary(config,secret,{loadSession:sessions.load,verifyCurrentAssurance:async()=>({active:true,mfaVerified:true}),async invoke(input){attempts++;await dispatch(input);throw new Error('private transport');}});
   await assert.rejects(lost(token),error=>error instanceof OwnerOperationUnavailable&&!error.message.includes('transport'));assert.equal(attempts,1);
  });
  await t.test('existing Hammy listings require a Hammy-bound session and stay separate from merchant drafts',async()=>{
   const otherStore='55555555-5555-4555-8555-555555555555';
   const hammyProduct=hammyCatalogueUuid('hammy-print-build-slowly-tee');
   const otherProduct='77777777-7777-4777-8777-777777777777';
   await admin(`INSERT INTO stores (id,tenant_id,name,slug) VALUES ('${otherStore}','${tenantId}','Hammy Store','other-pilot');
     INSERT INTO catalogue_products (id,slug,name) VALUES ('${hammyProduct}','hammy-print-build-slowly-tee','Existing tee'),('${otherProduct}','existing-other-tee','Different store item');
     INSERT INTO tenant_catalogue_products (tenant_id,store_id,product_id,merchant_sku,status) VALUES
       ('${tenantId}','${storeId}','${hammyProduct}','HAM-TEE','active'),('${tenantId}','${otherStore}','${otherProduct}','OTHER-TEE','active');
     INSERT INTO catalogue_product_variants (product_id,variant_code,sku,option_values) VALUES
       ('${hammyProduct}','HAM-TEE-WHT-M','HAM-TEE-WHT-M','{"colour":"White","size":"M"}'),
       ('${hammyProduct}','HAM-TEE-ASH-S','HAM-TEE-ASH-S','{"colour":"Ash","size":"S"}');
     INSERT INTO tenant_product_markets (tenant_id,tenant_catalogue_product_id,market_code,currency_code,customer_price,publication_status)
       SELECT tenant_id,id,'GB','GBP',28,'held' FROM tenant_catalogue_products WHERE product_id='${hammyProduct}';`);
   try {
    const service=createPrivateMerchantFirstProduct(config,secret,{...adapters,membershipDirectory:directory,sessions:createPostgresOwnerSessionLifecycle(client)});
    const products=createRemoteMerchantFirstProduct(config,secret,{loadSession:sessions.load,verifyCurrentAssurance:async()=>({active:true,mfaVerified:true}),
      invoke:request=>request.operation==='merchant.product.list'?service.list(request)
        :request.operation==='merchant.product.hammy.save'?service.saveHammy(request):service.readHammy(request)});
    const token=await login();
    const actual=await products.readHammy(token);
    assert.equal(actual.total,1);
    const [listing]=actual.listings;
    assert.equal(listing.sku, 'HAM-TEE');
    assert.equal(Number(listing.ukPrice), 28);
    assert.equal(listing.activeVariants, 2);
    assert.deepEqual(listing.details?.variants.map(variant => [variant.sku, variant.available]), [
     ['HAM-TEE-ASH-S', true], ['HAM-TEE-WHT-M', true],
    ]);
    const edit = {id: listing.id, revision: null, description: 'Edited UK preview description', pricePence: 2950, disabledSkus: ['HAM-TEE-WHT-M']};
    assert.equal(await products.saveHammy(token, {...edit, disabledSkus: ['HAM-TEE-LBL-XL']}), 'unavailable');
    assert.equal(await products.saveHammy(token, edit), 'saved');
    assert.equal(await products.saveHammy(token, {...edit, description: 'Stale edit'}), 'conflict');
    const [edited] = (await products.readHammy(token)).listings;
    assert.equal(edited.id, listing.id);
    assert.equal(edited.sku, listing.sku);
    assert.equal(Number(edited.ukPrice), 29.5);
    assert.equal(edited.publication, 'held');
    assert.equal(edited.details?.description, edit.description);
    assert.deepEqual(edited.details?.variants.map(variant => [variant.sku, variant.available]), [
     ['HAM-TEE-ASH-S', true], ['HAM-TEE-WHT-M', false],
    ]);
    assert.equal(mappingBySku(edited.details!.variants[1].sku)?.printfulVariantId, 4012);
    await db.exec('RESET ROLE');
    try {
     const verify = await db.query<{price:string}>(
      'SELECT customer_price::text AS price FROM tenant_product_markets WHERE tenant_catalogue_product_id=$1', [listing.id],
     );
     assert.equal(Number(verify.rows[0]?.price), 28);
    } finally {
     await db.exec('SET ROLE zayvi_app');
    }
    assert.equal(await products.saveHammy(token, {...edit, revision: edited.details!.revision, disabledSkus: []}), 'saved');
    assert.ok((await products.readHammy(token)).listings[0].details?.variants.every(variant => variant.available));
    assert.deepEqual(await products.list(token),[]);

    const otherFinish=createOwnerLoginCompletion({...config,storeId:otherStore},{...adapters,membershipDirectory:directory,writeSession:sessions.writeSession,async verifyLoginTokens(){
     const identity={issuer:providerIssuer,subject,mfaVerified:true as const,authenticationTime:Math.floor(Date.now()/1000)-10};
     return {identity,providerSession:{...identity,sessionId:'other-session',tokenId:'other-token'},expiresAt:Math.floor(Date.now()/1000)+600};
    }});
    const otherToken=(await otherFinish({accessToken:'fixture-access-token',idToken:'fixture-id-token',expiresIn:600},'nonce')).sessionToken;
    await assert.rejects(products.readHammy(otherToken),OwnerOperationUnavailable);
    assert.equal(await products.saveHammy(otherToken, edit), 'unavailable');
   } finally {
    await admin(`DELETE FROM zayvi_owner_auth.owner_sessions WHERE store_id='${otherStore}';
      DELETE FROM tenant_product_markets WHERE tenant_catalogue_product_id IN (SELECT id FROM tenant_catalogue_products WHERE product_id='${hammyProduct}');
      DELETE FROM tenant_catalogue_products WHERE product_id IN ('${hammyProduct}','${otherProduct}');
      DELETE FROM catalogue_product_variants WHERE product_id='${hammyProduct}';
      DELETE FROM catalogue_products WHERE id IN ('${hammyProduct}','${otherProduct}');
      DELETE FROM stores WHERE id='${otherStore}';`);
   }
  });
  await t.test('first product writes only an unpublished listing for the session-bound store and preserves it on retry',async()=>{
   const productPrivate=createPrivateMerchantFirstProduct(config,secret,{
    ...adapters,membershipDirectory:directory,sessions:createPostgresOwnerSessionLifecycle(client),
   });
   let proof:unknown;
   const products=createRemoteMerchantFirstProduct(config,secret,{
    loadSession:sessions.load,verifyCurrentAssurance:async()=>({active,mfaVerified}),
    async invoke(input){
     proof=input;
     switch(input.operation){
      case 'merchant.product.first.read': return productPrivate.read(input);
      case 'merchant.product.first.create': return productPrivate.create(input);
      case 'merchant.product.list': return productPrivate.list(input);
      case 'merchant.product.add': return productPrivate.add(input);
      case 'merchant.product.describe': return productPrivate.describe(input);
     }
    },
   });
   const token=await login();
   assert.equal(await products.read(token),null);
   const draft={name:'Travel pouch',industry:'Fashion',market:'GB',price:'12.90',description:'Made for short trips.',fulfilment:'own_stock'} as const;
   assert.deepEqual(await products.create(token,draft),draft);
   assert.deepEqual(await products.create(token,{...draft,name:'A second product'}),draft);
   await assert.rejects(productPrivate.read(proof),OwnerOperationUnavailable);
   assert.deepEqual(await products.read(token),draft);
   await db.exec('RESET ROLE');
   try{
    const rows=(await db.query(`SELECT cp.lifecycle_status, tcp.status,tcp.store_id, tpm.publication_status
     FROM catalogue_products cp JOIN tenant_catalogue_products tcp ON tcp.product_id=cp.id
     JOIN tenant_product_markets tpm ON tpm.tenant_catalogue_product_id=tcp.id`)).rows;
    assert.deepEqual(rows,[{lifecycle_status:'draft',status:'draft',store_id:storeId,publication_status:'not_listed'}]);
   }finally{await db.exec('SET ROLE zayvi_app');}
   const requestId = "09e3a663-d96c-410e-860d-b900636ec7ed";
   const second = {...draft,name:"Linen bag",category:"Everyday bags",market:"NG",price:"3500.00"} as const;
   assert.equal(await products.add(token,{requestId,product:second}),true);
   assert.equal(await products.add(token,{requestId,product:{...second,name:"Retry"}}),true);
   const catalogue=await products.list(token);
   assert.deepEqual(catalogue.map(item=>[item.name,item.market,item.isFirst]),[
    ["Travel pouch","GB",true],["Linen bag","NG",false],
   ]);
   assert.equal(catalogue[1].category,"Everyday bags");
   const collectionsFor = (market: "GB" | "NG") => merchantCollections(catalogue
    .filter(product=>product.market===market)
    .map(product=>({category:product.category??product.industry})));
   assert.deepEqual(collectionsFor("NG").map(item=>item.name),["Everyday bags"]);
   assert.equal(collectionsFor("GB").some(item=>item.name==="Everyday bags"),false);
   const categories = merchantCollections([{category:"Café"}, {category:"Cafe"}, {category:"Café"}, {category:"手工"}]);
   assert.equal(categories.length,3);
   assert.equal(new Set(categories.map(item=>item.slug)).size,3);
   assert(categories.every(item=>/^[a-z0-9-]+$/.test(item.slug)));
   assert.equal(await products.describe(token,{id:catalogue[1].id,description:"A linen bag for everyday carry."}),true);
   assert.equal(await products.describe(token,{id:requestId,description:"No matching product"}),false);
   assert.equal((await products.list(token))[1].description,"A linen bag for everyday carry.");
   assert.equal((await products.list(token))[1].category,"Everyday bags");
   assert.equal(await products.describe(token,{id:catalogue[1].id,description:"Updated",category:" Travel bags "}),true);
   assert.equal((await products.list(token))[1].category,"Travel bags");
   await assert.rejects(async()=>products.describe(token,{id:catalogue[1].id,description:"Updated",category:"a".repeat(65)}),OwnerOperationUnavailable);
   assert.equal(await products.describe(token,{id:catalogue[1].id,description:"Updated",category:""}),true);
   assert.equal((await products.list(token))[1].category,undefined);
   for (const salesChannel of ["marketplace","both","storefront"] as const) {
    assert.equal(await products.describe(token,{id:catalogue[1].id,description:"Updated",salesChannel}),true);
    const saved = (await products.list(token)).find(item=>item.id===catalogue[1].id)!;
    assert.equal(saved.salesChannel,salesChannel);
    assert.equal(isOnMerchantSalesChannel(saved.salesChannel,"marketplace"),salesChannel!=="storefront");
    assert.equal(isOnMerchantSalesChannel(saved.salesChannel,"storefront"),salesChannel!=="marketplace");
   }
   await db.exec('RESET ROLE');
   try {
    const result=await db.query(`SELECT publication_status FROM tenant_product_markets
      WHERE tenant_catalogue_product_id=$1`,[catalogue[1].id]);
    assert.deepEqual(result.rows,[{publication_status:'not_listed'}]);
   } finally { await db.exec('SET ROLE zayvi_app'); }

   await sessions.revoke(token);
   await assert.rejects(products.create(token,draft),OwnerOperationUnavailable);
  });
  await t.test('merchant homepage edits stay draft until private Preview publication and reject stale revisions',async()=>{
   const contentPrivate=createPrivateMerchantContent(config,secret,{
    ...adapters,membershipDirectory:directory,sessions:createPostgresOwnerSessionLifecycle(client),
   });
   const content=createRemoteMerchantContent(config,secret,{
    loadSession:sessions.load,verifyCurrentAssurance:async()=>({active,mfaVerified}),
    invoke:request=>request.operation==='merchant.content.read'?contentPrivate.read(request):contentPrivate.save(request),
   });
   const token=await login();
   assert.deepEqual(await content.read(token),{draft:null,published:null,revision:null});
   const copy:MerchantPreviewCopy={headline:'Meet Hammy',intro:'Clothes for everyday life.',about:'Made for short trips.',
    contactEmail:'support@example.test',deliveryAndReturns:'Contact us for return instructions.',
    menu:['contact','collection','about'],
    design:{themeId:'camden',palette:'night',font:'sans'},
    tabs:[{id:'befc3f06-6dc0-4a97-860e-1d59009cf243',title:'Size guide',body:'Check the measurements.'}]};
   const draft=await content.save(token,{copy,revision:null,publish:false});
   assert(!('conflict' in draft));
   assert.deepEqual(draft.draft,copy);
   assert.equal(draft.published,null);
   assert.deepEqual(await content.save(token,{copy,revision:null,publish:true}),{conflict:true});
   const published=await content.save(token,{copy,revision:draft.revision,publish:true});
   assert(!('conflict' in published));
   assert.deepEqual((await content.read(token)).published,copy);
   assert.deepEqual(merchantPreviewMenu(published.published,true).map(item=>item.label),['Contact Us','All products','About Us','Size guide']);
   assert.deepEqual(merchantPreviewMenu(published.published,false).map(item=>item.label),['Contact Us','About Us','Size guide']);
   assert.deepEqual(merchantPreviewMenu({...copy,menu:[],tabs:undefined},true),[]);
   assert.deepEqual(merchantPreviewMenu({...copy,menu:undefined},true).map(item=>item.label),['About Us','Contact Us','Delivery and returns','Size guide']);
   assert.equal(parseMerchantPreviewCopy({...copy,menu:['about','about']}),null);
   assert.equal(parseMerchantPreviewCopy({...copy,menu:['https://example.test']}),null);
   const tab = copy.tabs![0];
   assert.equal(parseMerchantPreviewCopy({...copy,tabs:[tab,{...tab,title:'FAQs'}]}),null);
   assert.equal(parseMerchantPreviewCopy({...copy,tabs:[{...tab,title:'  contact us ' }]}),null);
   assert.equal(parseMerchantPreviewCopy({...copy,design:{themeId:'unknown',palette:'night',font:'sans'}}),null);
   const editedCopy:MerchantPreviewCopy = {...copy,tabs:[{...tab,title:'Fit guide',body:'Updated measurements.'}],
    design:{themeId:'soho',palette:'paper',font:'serif'}};

   const edited = await content.save(token,{copy:editedCopy,revision:published.revision,publish:false});
   assert(!('conflict' in edited));
   assert.deepEqual(edited.draft,editedCopy);
   assert.deepEqual(edited.published,copy);
   const republished = await content.save(token,{copy:editedCopy,revision:edited.revision,publish:true});
   assert(!('conflict' in republished));
   assert.deepEqual((await content.read(token)).published,editedCopy);
   const fresh=await content.save(token,{copy:{headline:copy.headline,intro:copy.intro},revision:republished.revision,publish:false});
   assert(!('conflict' in fresh));
   assert.deepEqual(fresh.published,editedCopy);
   assert.equal(fresh.draft?.about,undefined);
   assert.deepEqual(fresh.draft?.design,editedCopy.design);
   const removed=await content.save(token,{copy:{headline:copy.headline,intro:copy.intro},revision:fresh.revision,publish:true});
   assert(!('conflict' in removed));
   assert.deepEqual((await content.read(token)).published,{headline:copy.headline,intro:copy.intro,design:editedCopy.design});
  });
  await t.test('merchant delivery separates market settings, preserves defaults and rejects stale edits',async()=>{
   const merchantDelivery=createPrivateMerchantDelivery(config,secret,{
    ...adapters,membershipDirectory:directory,sessions:createPostgresOwnerSessionLifecycle(client),
   });
   const delivery=createRemoteMerchantDelivery(config,secret,{
    loadSession:sessions.load,verifyCurrentAssurance:async()=>({active,mfaVerified}),
    invoke:request=>request.operation==='merchant.delivery.read'?merchantDelivery.read(request):merchantDelivery.save(request),
   });
   const token=await login();
   assert.deepEqual(await delivery.read(token),{market:'GB',settings:null});
   await admin(`UPDATE stores SET setup_profile='{"existing":true}'::jsonb WHERE id='${storeId}'`);
   const initial={area:'London',fee:'3.50',minimumDays:2,maximumDays:4,revision:null};
   const saved=await delivery.save(token,initial);
   assert.ok(!('conflict' in saved)&&saved.settings);
   assert.equal(saved.market,'GB');
   assert.equal(saved.settings.fee,'3.50');
   assert.deepEqual(await delivery.read(token),saved);
   assert.deepEqual(await delivery.save(token,{...initial,fee:'0'}),{conflict:true});
   assert.deepEqual(await delivery.read(token),saved);
   const updated=await delivery.save(token,{...initial,revision:saved.settings.revision,fee:'0'});
   assert.ok(!('conflict' in updated)&&updated.settings);
   assert.equal(updated.settings.fee,'0.00');
   assert.notEqual(updated.settings.revision,saved.settings.revision);
   assert.deepEqual(await delivery.read(token,'NG'),{market:'NG',settings:null});
   const nigeria=await delivery.save(token,{...initial,area:'Lagos',fee:'2500'},'NG');
   assert.ok(!('conflict' in nigeria)&&nigeria.settings);
   assert.equal(nigeria.market,'NG');
   assert.equal(nigeria.settings.fee,'2500.00');
   assert.deepEqual(await delivery.save(token,{...initial,revision:updated.settings.revision},'NG'),{conflict:true});
   assert.deepEqual(await delivery.read(token,'GB'),updated);
   assert.deepEqual(await delivery.read(token),updated);
   await assert.rejects(delivery.read(token,'US' as 'GB'),OwnerOperationUnavailable);
   await db.exec('RESET ROLE');
   try {
    assert.equal((await db.query<{existing:string}>(`SELECT setup_profile->>'existing' AS existing FROM stores WHERE id='${storeId}'`)).rows[0].existing,'true');
   } finally { await db.exec('SET ROLE zayvi_app'); }
   await sessions.revoke(token);
   await assert.rejects(delivery.save(token,initial),OwnerOperationUnavailable);
  });
  await t.test('Kredal test setup requires Nigeria delivery and pins approval to the stored connection',async()=>{
   for(const file of ['0005_orders_customers.sql','0006_order_idempotency_payments.sql','0007_kredal_pay_foundation.sql']){
    await admin(readFileSync(`database/migrations/${file}`,'utf8'));
   }
   const service=createPrivateMerchantKredal(config,secret,{
    ...adapters,membershipDirectory:directory,sessions:createPostgresOwnerSessionLifecycle(client),
   });
   const kredal=createRemoteMerchantKredal(config,secret,{
    loadSession:sessions.load,verifyCurrentAssurance:async()=>({active,mfaVerified}),
    invoke:request=>request.operation==='merchant.kredal.read'?service.read(request):service.save(request),
   });
   const token=await login();
   const pending={id:'kc_ola',status:'pending',approvalUrl:'https://pay.kredal.africa/approve/test'} as const;
   await admin(`UPDATE stores SET setup_profile=setup_profile #- '{merchantDelivery,NG}';`);
   assert.deepEqual(await kredal.read(token),{ready:false,connection:null});
   await assert.rejects(kredal.save(token,pending),OwnerOperationUnavailable);
   await admin(`UPDATE stores SET setup_profile=jsonb_set(setup_profile,'{merchantDelivery,NG}',setup_profile->'merchantDelivery'->'GB');`);
   assert.deepEqual(await kredal.read(token),{ready:true,connection:null});
   await assert.rejects(async()=>kredal.save(token,{...pending,approvalUrl:'https://pay.kredal.africa.example.test/approve'}),OwnerOperationUnavailable);
   assert.deepEqual(await kredal.save(token,pending),{ready:true,connection:pending});
   await assert.rejects(kredal.save(token,{...pending,id:'kc_other'}),OwnerOperationUnavailable);
   const approved={id:pending.id,status:'active',approvalUrl:null} as const;
   assert.deepEqual(await kredal.save(token,approved),{ready:true,connection:approved});
   assert.deepEqual(await kredal.save(token,pending),{ready:true,connection:approved});
   await sessions.revoke(token);
   await assert.rejects(kredal.read(token),OwnerOperationUnavailable);
  });
  await t.test('UK stock requires a matching cancellation or a fully refunded return with an explicit restock', async () => {
   const privateAccess={...adapters,membershipDirectory:directory,sessions:createPostgresOwnerSessionLifecycle(client)};
   const service=createPrivateSquareStock(config,secret,privateAccess);
   const update=createRemoteSquareStock(config,secret,{
    loadSession:sessions.load,verifyCurrentAssurance:async()=>({active,mfaVerified}),invoke:service,
   });
   const catalogueService=createPrivateMerchantFirstProduct(config,secret,privateAccess);
   const products=createRemoteMerchantFirstProduct(config,secret,{
    loadSession:sessions.load,verifyCurrentAssurance:async()=>({active,mfaVerified}),
    invoke:req=>req.operation==='merchant.product.describe'?catalogueService.describe(req):
     req.operation==='merchant.product.stock-history'?catalogueService.stockHistory(req):
      req.operation==='merchant.product.stock-schedule'?catalogueService.stockSchedule(req):catalogueService.list(req),
   });
   const token=await login();
   const product=(await products.list(token)).find(item=>item.isFirst && item.market==='GB');
   assert.ok(product);
   const sku='UK-TROLLEY-LAST';
   assert.equal(await products.describe(token,{id:product.id,description:product.description,variants:[{size:'Small',stock:1,sku}]}),true);
   const readProduct=async()=>(await products.list(token)).find(item=>item.id===product.id);
   assert.equal((await readProduct())?.previewStock,undefined);
   assert.deepEqual((await readProduct())?.previewStockTotals?.[sku],{held:0,sold:0,available:1});
   const first='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',second='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
   const claim={action:'hold',productId:product.id,sku} as const;
   const hold=await update(token,{...claim,reference:first});
   assert.equal(hold.state,'held');
   const square={orderId:'square-order-test',linkId:'square-link-test'};
   assert.equal((await update(token,{action:'attach',reference:first,square})).state,'saved');
   await assert.rejects(sweep({action:'list'}),/Ola Preview stock sweep is unavailable/);
   const idle={startedAt:Date.now(),checked:0,released:0,recorded:0,unresolved:0,errors:0};
   await assert.rejects(sweep({action:'report',run:idle}),/Ola Preview stock sweep is unavailable/);
   await admin(`UPDATE stores SET name='Ola' WHERE id='${storeId}'`);
   assert.deepEqual(await products.stockSchedule(token),{lastRun:null,lastActivity:null,expiredHolds:0});
   const now=Date.now();
   const worked={...idle,startedAt:now-4000,checked:2,released:1,errors:1};
   assert.equal(await sweep({action:'report',run:{...worked,startedAt:now+120000}}),false);
   assert.equal(await sweep({action:'report',run:{...worked,recorded:3}}),false);
   assert.equal(await sweep({action:'report',run:worked}),true);
   assert.equal(await sweep({action:'report',run:{...idle,startedAt:now-2000}}),true);
   assert.equal(await sweep({action:'report',run:{...worked,startedAt:now-6000,released:0,recorded:1}}),true);
   const health=await products.stockSchedule(token);
   assert.equal(health.lastRun?.startedAt,now-2000);
   assert.equal(health.lastRun?.errors,0);
   assert.equal(health.lastActivity?.released,1);
   assert.equal(health.lastActivity?.recorded,0);
   assert.equal(await sweep({action:'release-square',reference:first,square}),false);
   const blocked=await update(token,{...claim,reference:second});
   assert.deepEqual(blocked,{state:'blocked',existing:{reference:first,square,canExpire:false}});
   assert.deepEqual((await readProduct())?.previewStock,{[sku]:'held'});
   assert.equal((await readProduct())?.variants?.[0].stock,1);
   assert.deepEqual((await readProduct())?.previewStockTotals?.[sku],{held:1,sold:0,available:0,nextHoldExpiry:hold.expiresAt});
   const findExpired={action:'find-expired',productId:product.id,sku} as const;
   assert.equal((await update(token,findExpired)).state,'unavailable');
   assert.deepEqual(await products.stockHistory(token,product.id),[]);
   assert.equal(await products.describe(token,{id:product.id,description:product.description,variants:[{size:'Small',stock:2,sku}]}),true);
   const partiallyHeld=await readProduct();
   assert.equal(partiallyHeld?.previewStock,undefined);
   assert.deepEqual(partiallyHeld?.previewStockTotals?.[sku],{held:1,sold:0,available:1,nextHoldExpiry:hold.expiresAt});
   assert.equal(await products.describe(token,{id:product.id,description:product.description,variants:[{size:'Small',stock:1,sku}]}),true);
   await admin(`UPDATE stores SET setup_profile=jsonb_set(setup_profile,'{merchantPreviewStock,holds,0,expiresAt}','1')
    WHERE id='${storeId}';`);
   assert.equal((await products.stockSchedule(token)).expiredHolds,1);
   assert.deepEqual(await update(token,{...claim,reference:second}),{state:'blocked',existing:{reference:first,square,canExpire:true}});
   assert.deepEqual((await readProduct())?.previewStock,{[sku]:'held'});
   assert.deepEqual((await readProduct())?.previewStockTotals?.[sku],{held:1,sold:0,available:0,expiredHold:true,nextHoldExpiry:1});
   assert.equal((await update(token,{...findExpired,sku:'OTHER-SKU'})).state,'unavailable');
   assert.deepEqual(await update(token,findExpired),{state:'expired',reference:first,square});
   assert.deepEqual(await update(token,findExpired),{state:'expired',reference:first,square});
   assert.equal((await update(token,{action:'release',reference:first,square:{...square,linkId:'other-link'}})).state,'unavailable');
   assert.deepEqual(await sweep({action:'list'}),{square:[{reference:first,square}],kredal:null,seller:{id:storeId,name:'Ola'}});
   assert.equal(await sweep({action:'release-square',reference:first,square}),true);
   assert.equal(await sweep({action:'release-square',reference:first,square}),false);
   assert.equal((await products.stockSchedule(token)).expiredHolds,0);
   await admin(`UPDATE stores SET name='Hammy Store' WHERE id='${storeId}'`);
   assert.equal((await update(token,{action:'release',reference:first,square})).state,'saved');
   const releaseHistory=await products.stockHistory(token,product.id);
   assert.equal(releaseHistory.length,1);
   assert.deepEqual(releaseHistory.map(({sku,provider,reason})=>({sku,provider,reason})),[{sku,provider:'square',reason:'cancelled'}]);
   assert.deepEqual(await products.stockHistory(token,'62000000-0000-4000-8000-000000000001'),[]);
   assert.equal((await readProduct())?.previewStock,undefined);
   assert.deepEqual((await readProduct())?.previewStockTotals?.[sku],{held:0,sold:0,available:1});
   assert.equal((await update(token,findExpired)).state,'unavailable');
   assert.equal((await update(token,{...claim,reference:second})).state,'held');
   await admin(readFileSync('database/migrations/0025_order_delivery_address.sql','utf8'));
   const paidLink={orderId:'square-paid-order-test',linkId:'square-paid-link-test'};
   const quote={productName:product.name,priceMinor:3999,deliveryMinor:395,manualVariant:{size:'Small',sku}};
   assert.equal((await update(token,{action:'attach',reference:second,square:paidLink,
    quote:{...quote,manualVariant:{...quote.manualVariant,sku:'OTHER-SKU'}}})).state,'unavailable');
   assert.equal((await update(token,{action:'attach',reference:second,square:paidLink,quote})).state,'saved');
   const assurance={loadSession:sessions.load,verifyCurrentAssurance:async()=>({active,mfaVerified})};
   const recordOrder=createRemoteMerchantSquareOrder(config,secret,{
    ...assurance,invoke:createPrivateMerchantSquareOrder(config,secret,privateAccess),
   });
   const advanceReturn=createRemoteMerchantTestReturn(config,secret,{
    ...assurance,invoke:createPrivateMerchantTestReturn(config,secret,privateAccess),
   });
   const capture={storeId,productId:product.id,productName:product.name,squareOrderId:paidLink.orderId,
    paymentId:'square-paid-payment-test',amountMinor:4394,priceMinor:3999,deliveryMinor:395,
    manualVariant:{size:'Small',sku},stockAttempt:second};
   const settle={action:'record-square',reference:second,square:paidLink,paymentId:capture.paymentId,amountMinor:capture.amountMinor} as const;
   await admin(`UPDATE stores SET name='Ola' WHERE id='${storeId}'`);
   assert.equal(await sweep(settle),false);
   await admin(`UPDATE stores SET setup_profile=jsonb_set(setup_profile,'{merchantPreviewStock,holds,0,expiresAt}','1') WHERE id='${storeId}'`);
   assert.deepEqual(await sweep({action:'list'}),{square:[{reference:second,square:paidLink,amountMinor:4394}],kredal:null,seller:{id:storeId,name:'Ola'}});
   assert.equal(await sweep({...settle,amountMinor:4395}),false);
   assert.equal(await sweep({...settle,square:{...paidLink,orderId:'different-order'}}),false);
   assert.equal(await sweep(settle),true);
   assert.equal(await sweep(settle),false);
   await admin(`UPDATE stores SET name='Hammy Store' WHERE id='${storeId}'`);
   assert.equal(await recordOrder(token,capture),true);
   assert.deepEqual((await readProduct())?.previewStock,{[sku]:'sold-out'});
   assert.deepEqual((await readProduct())?.previewStockTotals?.[sku],{held:0,sold:1,available:0});
   const {orderNumber:reference}=merchantSquareOrderIdentity(paidLink.orderId);
   await assert.rejects(advanceReturn(token,{reference,action:'restock'}),OwnerOperationUnavailable);
   for (const action of ['dispatch','deliver','request','approve','receive'] as const) assert.equal(await advanceReturn(token,{reference,action}),true);
   await assert.rejects(advanceReturn(token,{reference,action:'restock'}),OwnerOperationUnavailable);
   assert.equal(await advanceReturn(token,{reference,action:'record-refund',amountMinor:4394}),true);
   assert.deepEqual((await readProduct())?.previewStock,{[sku]:'sold-out'});
   assert.deepEqual((await readProduct())?.previewStockTotals?.[sku],{held:0,sold:1,available:0});
   assert.equal((await update(token,{...claim,reference:first})).state,'unavailable');
   assert.equal(await advanceReturn(token,{reference,action:'restock'}),true);
   assert.equal((await readProduct())?.previewStock,undefined);
   assert.deepEqual((await readProduct())?.previewStockTotals?.[sku],{held:0,sold:0,available:1});
   assert.equal(await advanceReturn(token,{reference,action:'restock'}),true);
   assert.equal(await recordOrder(token,capture),true);
   assert.equal((await update(token,{...claim,reference:first})).state,'held');
   assert.equal((await update(token,{...claim,reference:second})).state,'blocked');
   const verificationLink={orderId:'square-restocked-test-order',linkId:'square-restocked-test-link'};
   assert.equal((await update(token,{action:'attach',reference:first,square:verificationLink})).state,'saved');
   assert.equal((await update(token,{action:'release',reference:first,square:verificationLink})).state,'saved');
   assert.equal(await products.describe(token,{id:product.id,description:product.description,variants:[]}),true);
   await admin(`DELETE FROM commerce_payment_attempts WHERE order_id IN (SELECT id FROM commerce_orders WHERE order_number='${reference}');
    DELETE FROM commerce_order_items WHERE order_id IN (SELECT id FROM commerce_orders WHERE order_number='${reference}');
    DELETE FROM commerce_orders WHERE order_number='${reference}';`);
  });
  await t.test('merchant checkout pins the quote and connection, reuses the reference and verifies the matching payment',async()=>{
   const service=createPrivateMerchantTestCheckout(config,secret,{
    ...adapters,membershipDirectory:directory,sessions:createPostgresOwnerSessionLifecycle(client),
   });
   const checkout=createRemoteMerchantTestCheckout(config,secret,{
    loadSession:sessions.load,verifyCurrentAssurance:async()=>({active,mfaVerified}),
    invoke:request=>{
     switch(request.operation){
      case 'merchant.checkout.start': return service.start(request);
      case 'merchant.checkout.restart': return service.restart(request);
      case 'merchant.checkout.save': return service.save(request);
      case 'merchant.checkout.read': return service.read(request);
     }
    },
   });
   const token=await login();
   await admin(`UPDATE stores SET setup_profile=jsonb_set(setup_profile,'{merchantDelivery,NG,fee}','"2.50"')`);
   const privateProducts=createPrivateMerchantFirstProduct(config,secret,{
    ...adapters,membershipDirectory:directory,sessions:createPostgresOwnerSessionLifecycle(client),
   });
   const products=createRemoteMerchantFirstProduct(config,secret,{
    loadSession:sessions.load,verifyCurrentAssurance:async()=>({active,mfaVerified}),
    invoke:request=>request.operation==="merchant.product.describe"?privateProducts.describe(request):
     request.operation==="merchant.product.stock-history"?privateProducts.stockHistory(request):privateProducts.list(request),
   });
   const catalogue=await products.list(token);
   const nigeriaProduct=catalogue.find(item=>item.name==="Linen bag");
   const ukProduct=catalogue.find(item=>item.isFirst);
   assert.ok(nigeriaProduct&&ukProduct);
   assert.equal(ukProduct.market,"GB");
   assert.equal((await checkout.read(token,ukProduct.id)).quote,null);
   assert.equal((await checkout.read(token)).quote?.product,"Linen bag");
   assert.equal((await checkout.read(token,"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")).quote,null);
   assert.deepEqual((await checkout.read(token,nigeriaProduct.id)).quote,
    {product:"Linen bag",area:"London",priceMinor:350000,deliveryMinor:250});
   await admin(`UPDATE tenant_product_markets SET market_code='NG',currency_code='NGN' WHERE tenant_catalogue_product_id='${ukProduct.id}';
    UPDATE tenant_catalogue_products SET listing_overrides=jsonb_set(listing_overrides,'{firstMarket}','"NG"') WHERE id='${ukProduct.id}';`);
   const before=await checkout.read(token);
   assert.deepEqual(before,{quote:{product:'Travel pouch',area:'London',priceMinor:1290,deliveryMinor:250},order:null});
   const started=await checkout.start(token);
   const order=started.order;
   assert.ok(order);
   assert.equal(order.connectionId,'kc_ola');
   await admin(`UPDATE stores SET setup_profile=jsonb_set(setup_profile,'{merchantDelivery,NG,fee}','"3.75"')`);
   assert.deepEqual(await checkout.start(token),started);

   const response={id:'rq_ola',reference:order.reference,amount_minor:1540,currency:'NGN',payment_state:'succeeded'};
   const pending=acceptKredalTestPayment(order,{...response,checkout_url:'https://pay.kredal.africa/test'},true);
   assert.ok(pending);
   assert.equal(pending.status,'pending');
   assert.equal(acceptKredalTestPayment(order,{...response,checkout_url:'https://pay.kredal.africa.invalid/test'},true),null);
   const attached=await checkout.save(token,pending);
   assert.ok(attached.order);
   await assert.rejects(checkout.restart(token,order.reference,nigeriaProduct.id),OwnerOperationUnavailable);
   await assert.rejects(checkout.start(token,nigeriaProduct.id),OwnerOperationUnavailable);
   assert.equal((await checkout.read(token,nigeriaProduct.id)).order?.reference,order.reference);
   assert.equal(acceptKredalTestPayment(attached.order,{...response,id:'another_payment'}),null);
   assert.equal(acceptKredalTestPayment(attached.order,{...response,amount_minor:1500}),null);
   assert.equal(acceptKredalTestPayment(attached.order,{...response,currency:'GBP'}),null);
   assert.equal(acceptKredalTestPayment(attached.order,{...response,reference:undefined}),null);
   const verified=acceptKredalTestPayment(attached.order,response);
   assert.ok(verified);
   await assert.rejects(checkout.save(token,{...verified,paymentId:'another_payment'}),OwnerOperationUnavailable);
   await admin(readFileSync('database/migrations/0032_merchant_test_checkout_lookup.sql','utf8'));
   await db.exec('BEGIN');
   try {
    await db.query("SELECT set_config('app.merchant_test_checkout_reference','previous-value',true)");
    const resolved=await db.query('SELECT tenant_id,store_id FROM zayvi_test_checkout.resolve_store($1)',[order.reference]);
    assert.deepEqual(resolved.rows,[{tenant_id:tenantId,store_id:storeId}]);
    const previous=await db.query("SELECT current_setting('app.merchant_test_checkout_reference') AS reference");
    assert.deepEqual(previous.rows,[{reference:'previous-value'}]);
   } finally { await db.exec('ROLLBACK'); }
   const webhook=createPrivateMerchantCheckoutConfirmation(secret,client,adapters);
   const background=createRemoteMerchantCheckoutConfirmation(secret,webhook);
   const event={id:'evt_ola',type:'payment.paid',sequence:7,livemode:false,
    data:{reference:order.reference,id:'rq_ola',connection_id:'kc_ola',seller_ref:storeId}};
   const verifiedConnection={id:'kc_ola',status:'active',seller_ref:storeId,business_name:'Hammy Store'};
   assert.equal(kredalSellerBinding(verifiedConnection,order.connectionId,{id:storeId,name:" Hammy Store "}),"active");
   assert.equal(kredalSellerBinding({...verifiedConnection,business_name:"Zayna’s Market place"},order.connectionId,{id:storeId,name:"Hammy Store"}),"different_payee");
   const identity=readMerchantCheckoutPaidEvent(event);
   assert.ok(identity);
   assert.equal(readMerchantCheckoutPaidEvent({...event,livemode:true}),null);
   assert.equal(readMerchantCheckoutPaidEvent({...event,type:'payment.failed'}),null);
   assert.equal(confirmMerchantCheckoutProviderPayment(identity,{...response,payment_state:'pending'},verifiedConnection),null);
   assert.equal(confirmMerchantCheckoutProviderPayment(identity,{...response,id:'rq_other'},verifiedConnection),null);
   const confirmed=confirmMerchantCheckoutProviderPayment(identity,response,verifiedConnection);
   assert.ok(confirmed);
   await sessions.revoke(token);
   await assert.rejects(checkout.start(token),OwnerOperationUnavailable);
   await assert.rejects(createRemoteMerchantCheckoutConfirmation(randomBytes(32),webhook)(confirmed));
   assert.equal(await background({...confirmed,amountMinor:1539}),'ignored');
   assert.equal(await background({...confirmed,payee:'Another Store'}),'ignored');
   await admin(`UPDATE stores SET setup_profile=setup_profile #- '{merchantTestCheckout,payeeVerified}' WHERE id='${storeId}'`);
   assert.equal(await background(confirmed),'ignored');
   const oldPending=await login();
   assert.equal((await checkout.read(oldPending)).order,null);
   await sessions.revoke(oldPending);
   await admin(`UPDATE stores SET setup_profile=jsonb_set(setup_profile,'{merchantTestCheckout,payeeVerified}','true') WHERE id='${storeId}'`);
   assert.equal(await background({...confirmed,connectionId:'kc_other'}),'ignored');
   assert.equal(await background({...confirmed,paymentId:'rq_other'}),'ignored');
   assert.equal(await background({...confirmed,reference:'zayvi-test-00000000-0000-0000-0000-000000000000'}),'ignored');

   // The verified payment enters order history before a buyer starts another checkout.
   const readHistory = () => adapters.transactions.withTenantTransaction(tenantId, () =>
    adapters.withTenantClient(tenantId, async scoped => (await scoped.query(
     `SELECT setup_profile->'merchantKredalTestHistory'->($2::text) AS history FROM stores WHERE id=$1::uuid`,
     [storeId, order.reference],
    )).rows[0]?.history));
   queries.length=0;
   assert.equal(await background(confirmed),'confirmed');
   const historical = await readHistory();
   assert.ok(historical && typeof historical === 'object' && 'createdAt' in historical);
   const savedHistory = historical as { status?: string; totalMinor?: number; checkout?: TestCheckoutOrder };
   assert.equal(savedHistory.status,'paid');
   assert.equal(savedHistory.totalMinor,1540);
   assert.equal(savedHistory.checkout?.payment?.status,'paid');
   assert.equal(savedHistory.checkout?.reference,order.reference);
   assert.ok(typeof historical.createdAt === 'string' && Number.isFinite(Date.parse(historical.createdAt)));
   assert.equal(await background(confirmed),'confirmed');
   assert.equal(queries.filter(sql=>sql.includes('UPDATE public.stores AS s')).length,1);
   assert.deepEqual(await readHistory(),historical);

   // A retried webhook also repairs payments recorded before history was written on confirmation.
   await admin(`UPDATE stores SET setup_profile=setup_profile #- '{merchantKredalTestHistory,${order.reference}}' WHERE id='${storeId}'`);
   assert.equal(await readHistory(),null);
   assert.equal(await background(confirmed),'confirmed');
   assert.ok(await readHistory());
   const signedInAgain=await login();
   const paid=await checkout.read(signedInAgain);
   assert.equal(paid.order?.payment?.status,'paid');
   assert.deepEqual(await checkout.save(signedInAgain,pending),paid);
   const size = { sku: 'NG-SHOE-42', size: 'EU 42', stock: 1, price: '3650.00', sizeNote: 'Regular fit' };
   const soldOut = { sku: 'NG-SHOE-43', size: 'EU 43', stock: 0 };
   assert.equal(await products.describe(signedInAgain,{id:nigeriaProduct.id,description:nigeriaProduct.description,variants:[size,soldOut]}),true);
   assert.deepEqual((await products.list(signedInAgain)).find(item=>item.id===nigeriaProduct.id)?.variants,[size,soldOut]);
   await assert.rejects(async()=>products.describe(signedInAgain,{id:nigeriaProduct.id,description:'',variants:[size,{...soldOut,sku:size.sku.toLowerCase()}]}),OwnerOperationUnavailable);
   assert.equal((await checkout.read(signedInAgain,nigeriaProduct.id)).quote,null);
   assert.equal((await checkout.read(signedInAgain,nigeriaProduct.id,soldOut.sku)).quote,null);
   assert.equal((await checkout.read(signedInAgain,nigeriaProduct.id,size.sku)).quote?.variant?.size,size.size);
   assert.equal((await checkout.read(signedInAgain,nigeriaProduct.id,size.sku,true)).quote?.priceMinor,350000);
   await assert.rejects(checkout.restart(signedInAgain,order.reference,nigeriaProduct.id,soldOut.sku),OwnerOperationUnavailable);
   let newTest=await checkout.restart(signedInAgain,order.reference,nigeriaProduct.id,size.sku);
   assert.ok(newTest.order);
   assert.notEqual(newTest.order.reference,order.reference);
   assert.equal(newTest.order.connectionId,order.connectionId);
   assert.equal(newTest.order.payment,null);
   assert.equal(newTest.order.quote.deliveryMinor,375);
   assert.equal(newTest.order.quote.priceMinor,365000);
   assert.equal(newTest.order.productId,nigeriaProduct.id);
   assert.deepEqual(newTest.order.quote.variant,{sku:size.sku,size:size.size});
   const readNigeriaListing=async()=>(await products.list(signedInAgain)).find(item=>item.id===nigeriaProduct.id);
   assert.deepEqual((await readNigeriaListing())?.previewStock,{[size.sku]:'held'});
   assert.deepEqual((await readNigeriaListing())?.previewStockTotals,{
    [size.sku]:{held:1,sold:0,available:0},
    [soldOut.sku]:{held:0,sold:0,available:0},
   });
   assert.equal((await checkout.start(signedInAgain,nigeriaProduct.id,size.sku)).stock,'held');
   await assert.rejects(checkout.start(signedInAgain,nigeriaProduct.id,soldOut.sku),OwnerOperationUnavailable);
   await assert.rejects(checkout.restart(signedInAgain,order.reference),OwnerOperationUnavailable);
   assert.equal(await background(confirmed),'ignored');
   assert.deepEqual(await checkout.read(signedInAgain),newTest);
   const unopened=newTest.order;
   await admin(`UPDATE stores SET name='Ola' WHERE id='${storeId}'`);
   assert.deepEqual(await sweep({action:'list'}),{square:[],kredal:null,seller:{id:storeId,name:'Ola'}});
   assert.equal((await readNigeriaListing())?.previewStockTotals?.[size.sku]?.held,1);
   await admin(`UPDATE stores SET setup_profile=jsonb_set(
     jsonb_set(setup_profile,'{merchantTestCheckout,stockHeldUntil}','1'),
     '{merchantPreviewStock,holds}',(
       SELECT jsonb_agg(CASE WHEN hold->>'reference'='${unopened.reference}' THEN jsonb_set(hold,'{expiresAt}','1') ELSE hold END)
       FROM jsonb_array_elements(setup_profile->'merchantPreviewStock'->'holds') hold
     )) WHERE id='${storeId}'`);
   assert.deepEqual(await sweep({action:'list'}),{square:[],kredal:null,unopenedReleased:true,seller:{id:storeId,name:'Ola'}});
   assert.deepEqual(await sweep({action:'list'}),{square:[],kredal:null,seller:{id:storeId,name:'Ola'}});
   assert.equal((await checkout.read(signedInAgain)).order,null);
   assert.deepEqual((await readNigeriaListing())?.previewStockTotals?.[size.sku],{held:0,sold:0,available:1});
   const late=acceptKredalTestPayment(unopened,{id:'rq_late_link',checkout_url:'https://pay.kredal.africa/test'},true);
   assert.ok(late);
   await assert.rejects(checkout.save(signedInAgain,late),OwnerOperationUnavailable);
   await admin(`UPDATE stores SET name='Hammy Store' WHERE id='${storeId}'`);
   newTest=await checkout.start(signedInAgain,nigeriaProduct.id,size.sku);
   assert.ok(newTest.order);
   assert.notEqual(newTest.order.reference,unopened.reference);
   for(const terminal of ['failed','expired'] as const){
    assert.ok(newTest.order?.stockHeldUntil);
    const reference: string=newTest.order.reference;
    const provider={id:'rq_ola_'+terminal,reference,amount_minor:365375,currency:'NGN',payment_state:terminal};
    const opened=acceptKredalTestPayment(newTest.order,{...provider,checkout_url:'https://pay.kredal.africa/test'},true);
    assert.ok(opened);
    const attached=await checkout.save(signedInAgain,opened);
    assert.ok(attached.order);
    assert.deepEqual((await readNigeriaListing())?.previewStockTotals?.[size.sku],
     {held:1,sold:0,available:0,nextHoldExpiry:newTest.order.stockHeldUntil});
    assert.equal((await checkout.start(signedInAgain,nigeriaProduct.id,size.sku)).stock,'held');
    await admin(`UPDATE stores SET setup_profile=jsonb_set(setup_profile,'{merchantPreviewStock,holds}',(
     SELECT jsonb_agg(CASE WHEN hold->>'reference'='${reference}' THEN jsonb_set(hold,'{expiresAt}','1') ELSE hold END)
     FROM jsonb_array_elements(setup_profile->'merchantPreviewStock'->'holds') hold
    )) WHERE id='${storeId}'`);
    assert.deepEqual((await readNigeriaListing())?.previewStockTotals?.[size.sku],{held:1,sold:0,available:0,expiredHold:true,nextHoldExpiry:1});
    const payment=acceptKredalTestPayment(attached.order,provider);
    assert.ok(payment);
    if(terminal==='failed'){
     await admin(`UPDATE stores SET name='Ola' WHERE id='${storeId}'`);
     await admin(`UPDATE stores SET setup_profile=jsonb_set(setup_profile,'{merchantTestCheckout,stockHeldUntil}','1') WHERE id='${storeId}'`);
     const reply=await sweep({action:'list'}) as {kredal:TestCheckoutOrder};
     assert.equal(reply.kredal.reference,reference);
     assert.equal(await sweep({action:'release-kredal',payment:{...payment,status:'paid'}}),false);
     assert.equal(await sweep({action:'release-kredal',payment:{...payment,paymentId:'rq_different'}}),false);
     assert.equal(await sweep({action:'release-kredal',payment}),true);
     assert.equal(await sweep({action:'release-kredal',payment}),false);
     await admin(`UPDATE stores SET name='Hammy Store' WHERE id='${storeId}'`);
    }
    assert.equal((await checkout.save(signedInAgain,payment)).order?.payment?.status,terminal);
    assert.equal((await checkout.save(signedInAgain,payment)).order?.payment?.status,terminal);
    assert.equal((await readNigeriaListing())?.previewStock,undefined);
    assert.deepEqual((await readNigeriaListing())?.previewStockTotals?.[size.sku],{held:0,sold:0,available:1});
    newTest=await checkout.restart(signedInAgain,reference,nigeriaProduct.id,size.sku);
    assert.ok(newTest.order);
    assert.notEqual(newTest.order.reference,reference);
   }
   const ngReleaseHistory=await products.stockHistory(signedInAgain,nigeriaProduct.id);
   assert.deepEqual(ngReleaseHistory.map(({reason})=>reason).sort(),['checkout_not_opened','expired','failed']);
   assert.ok(ngReleaseHistory.every(entry=>entry.sku===size.sku && entry.provider==='kredal'));
   assert.ok(newTest.order);
   const variantResponse={id:'rq_ola_variant',reference:newTest.order.reference,amount_minor:365375,currency:'NGN',payment_state:'succeeded'};
   const variantPending=acceptKredalTestPayment(newTest.order,{...variantResponse,checkout_url:'https://pay.kredal.africa/test'},true);
   assert.ok(variantPending);
   const variantAttached=await checkout.save(signedInAgain,variantPending);
   assert.ok(variantAttached.order);
   assert.equal(await products.describe(signedInAgain,{id:nigeriaProduct.id,description:nigeriaProduct.description,variants:[]}),true);
   const variantVerified=acceptKredalTestPayment(variantAttached.order,variantResponse);
   assert.ok(variantVerified);
   await admin(`UPDATE stores SET name='Ola', setup_profile=jsonb_set(
     jsonb_set(setup_profile,'{merchantTestCheckout,stockHeldUntil}','1'),
     '{merchantPreviewStock,holds,0,expiresAt}','1') WHERE id='${storeId}'`);
   assert.equal(await sweep({action:'record-kredal',payment:{...variantVerified,paymentId:'rq_other'}}),false);
   assert.equal(await sweep({action:'record-kredal',payment:variantVerified}),true);
   assert.equal(await sweep({action:'record-kredal',payment:variantVerified}),false);
   await admin(`UPDATE stores SET name='Hammy Store' WHERE id='${storeId}'`);
   assert.equal((await checkout.save(signedInAgain,variantVerified)).order?.payment?.status,'paid');
   const historyVariant=await adapters.transactions.withTenantTransaction(tenantId,()=>adapters.withTenantClient(tenantId,async scoped=>
    (await scoped.query("SELECT setup_profile->'merchantKredalTestHistory'->($2::text)->'variant' AS variant FROM stores WHERE id=$1::uuid",[storeId,newTest.order!.reference])).rows[0]?.variant));
   assert.deepEqual(historyVariant,{sku:size.sku,size:size.size});
   const kredalService=createPrivateMerchantKredal(config,secret,{
    ...adapters,membershipDirectory:directory,sessions:createPostgresOwnerSessionLifecycle(client),
   });
   const management=createRemoteMerchantKredal(config,secret,{
    loadSession:sessions.load,verifyCurrentAssurance:async()=>({active,mfaVerified}),
    invoke:request=>request.operation==='merchant.kredal.read'?kredalService.read(request):kredalService.save(request),
   });
   await management.save(signedInAgain,{id:order.connectionId,status:'revoked',approvalUrl:null});
   await management.save(signedInAgain,{id:'kc_replacement',status:'pending',approvalUrl:'https://pay.kredal.africa/approve/test'});
   await management.save(signedInAgain,{id:'kc_replacement',status:'active',approvalUrl:null});
   assert.equal((await checkout.read(signedInAgain)).order,null);
   const replacement=await checkout.start(signedInAgain,nigeriaProduct.id);
   assert.equal(replacement.order?.connectionId,'kc_replacement');
   assert.notEqual(replacement.order?.reference,newTest.order.reference);
   assert.equal(await background(confirmed),'ignored');
   await sessions.revoke(signedInAgain);
  });
  await t.test('seller orders isolate store-specific shipments and open returns',async()=>{
   for (const file of ['0011_inventory_ledger.sql','0012_supplier_registry.sql','0013_fulfilment_planning.sql',
    '0014_fulfilment_execution.sql','0022_returns_reverse_inventory.sql']) {
    await admin(readFileSync(`database/migrations/${file}`,'utf8'));
   }
   await admin(`
    INSERT INTO stores(id,tenant_id,name,slug)
    VALUES ('62000000-0000-4000-8000-000000000001','${tenantId}','Other Store','other-orders');
    INSERT INTO commerce_orders (tenant_id,store_id,order_number,market_code,currency_code,order_status,
      payment_status,fulfilment_status,customer_name,customer_email,subtotal,total,source,created_at)
    VALUES
      ('${tenantId}','${storeId}','ZV-SELLER-ORDER','GB','GBP','confirmed','paid','processing',
        'Private customer','private@example.test',42.95,42.95,'preview','2026-12-03T13:14:15Z'),
      ('${tenantId}','62000000-0000-4000-8000-000000000001','ZV-OTHER-STORE','NG','NGN','confirmed','paid','unfulfilled',
        'Other customer','other@example.test',7500,7500,'storefront','2026-12-03T13:14:16Z');
    INSERT INTO commerce_returns(tenant_id,order_id,return_number,status,refund_status,reason,review_note,currency_code,requested_at,updated_at)
    SELECT tenant_id,id,return_number,status,refund_status,'Private reason','Internal review',currency_code,request_time::timestamptz,request_time::timestamptz
    FROM commerce_orders
    CROSS JOIN (VALUES
      ('ZV-SELLER-ORDER','ZV-RETURN-OPEN','requested','pending_provider','2026-12-06T10:00:00Z'),
      ('ZV-SELLER-ORDER','ZV-RETURN-DONE','completed','refunded','2026-12-05T10:00:00Z'),
      ('ZV-OTHER-STORE','ZV-PRIVATE-RETURN','requested','not_requested','2026-12-06T10:00:00Z')
    ) AS r(for_order,return_number,status,refund_status,request_time)
    WHERE order_number=for_order;
    INSERT INTO commerce_inventory_locations(tenant_id,store_id,code,name)
    SELECT tenant_id,store_id,'dispatch-fixture','Fixture location'
    FROM commerce_orders WHERE order_number IN ('ZV-SELLER-ORDER','ZV-OTHER-STORE');
    INSERT INTO commerce_inventory_levels(tenant_id,location_id,tenant_catalogue_product_id,on_hand)
    SELECT l.tenant_id,l.id,p.id,10 FROM commerce_inventory_locations l
    JOIN tenant_catalogue_products p ON p.tenant_id=l.tenant_id AND p.store_id='${storeId}';
    INSERT INTO commerce_order_items(tenant_id,order_id,tenant_catalogue_product_id,product_id,
      product_name,quantity,unit_price,line_total,currency_code)
    SELECT o.tenant_id,o.id,p.id,p.product_id,item.name,1,1,1,o.currency_code
    FROM commerce_orders o JOIN tenant_catalogue_products p
      ON p.tenant_id=o.tenant_id AND p.store_id='${storeId}'
    CROSS JOIN (VALUES ('Parcel one'),('Parcel two'),('Still packing')) AS item(name)
    WHERE o.order_number IN ('ZV-SELLER-ORDER','ZV-OTHER-STORE')
      AND p.id = (SELECT id FROM tenant_catalogue_products WHERE store_id='${storeId}' ORDER BY id LIMIT 1);
    INSERT INTO commerce_fulfilment_plans(tenant_id,order_id,status)
    SELECT tenant_id,id,'approved' FROM commerce_orders WHERE order_number IN ('ZV-SELLER-ORDER','ZV-OTHER-STORE');
    INSERT INTO commerce_fulfilment_allocations(tenant_id,fulfilment_plan_id,order_item_id,source_type,
      inventory_level_id,quantity,currency_code,execution_status,carrier,tracking_number,dispatched_at,delivered_at)
    SELECT o.tenant_id,p.id,i.id,'own_stock',l.id,1,o.currency_code,
      CASE i.product_name WHEN 'Parcel one' THEN 'delivered' WHEN 'Parcel two' THEN 'dispatched' ELSE 'pending' END,
      CASE i.product_name WHEN 'Parcel one' THEN 'Courier' END,
      CASE o.order_number WHEN 'ZV-OTHER-STORE' THEN 'PRIVATE-TRACKING'
        ELSE CASE i.product_name WHEN 'Parcel one' THEN 'TRACK-42' END END,
      CASE WHEN i.product_name <> 'Still packing' THEN '2026-12-04T10:00:00Z'::timestamptz END,
      CASE WHEN i.product_name = 'Parcel one' THEN '2026-12-05T12:00:00Z'::timestamptz END
    FROM commerce_orders o
    JOIN commerce_fulfilment_plans p ON p.tenant_id=o.tenant_id AND p.order_id=o.id
    JOIN commerce_order_items i ON i.tenant_id=o.tenant_id AND i.order_id=o.id
    JOIN commerce_inventory_locations loc ON loc.tenant_id=o.tenant_id AND loc.store_id=o.store_id
    JOIN commerce_inventory_levels l ON l.tenant_id=o.tenant_id AND l.location_id=loc.id
      AND l.tenant_catalogue_product_id=i.tenant_catalogue_product_id;`);
   const service=createPrivateMerchantOrders(config,secret,{
    ...adapters,membershipDirectory:directory,sessions:createPostgresOwnerSessionLifecycle(client),
   });
   const orders=createRemoteMerchantOrders(config,secret,{
    loadSession:sessions.load,verifyCurrentAssurance:async()=>({active:true,mfaVerified:true}),invoke:service,
   });
   const token=await login();
   const history = await orders(token);
   const kredalHistory = history.filter(order => order.orderNumber.startsWith('zayvi-test-'));
   assert.equal(kredalHistory.length, 2);
   const legacyOrder = kredalHistory.find(order => order.total === '15.40');
   const variantOrder = kredalHistory.find(order => order.total === '3653.75');
   assert.equal(legacyOrder?.paymentStatus, 'paid');
   assert.equal(legacyOrder?.preview, true);
   assert.equal(legacyOrder?.testVariants, undefined);
   assert.equal(variantOrder?.paymentStatus, 'paid');
   assert.deepEqual(variantOrder?.testVariants, [{sku:'NG-SHOE-42',size:'EU 42'}]);
   assert.deepEqual(history.filter(order => !order.orderNumber.startsWith('zayvi-test-')),[{
    orderNumber:'ZV-SELLER-ORDER',market:'GB',currency:'GBP',total:'42.9500',orderStatus:'confirmed',
    paymentStatus:'paid',fulfilmentStatus:'processing',createdAt:'2026-12-03T13:14:15Z',preview:true,openReturns:1,
    returns:[
     {reference:'ZV-RETURN-OPEN',status:'requested',refundStatus:'pending_provider',requestedAt:'2026-12-06T10:00:00Z'},
     {reference:'ZV-RETURN-DONE',status:'completed',refundStatus:'refunded',requestedAt:'2026-12-05T10:00:00Z'},
    ],
    shipments:[
     {productName:'Parcel one',quantity:1,status:'delivered',carrier:'Courier',trackingNumber:'TRACK-42',
      dispatchedAt:'2026-12-04T10:00:00Z',deliveredAt:'2026-12-05T12:00:00Z'},
     {productName:'Parcel two',quantity:1,status:'dispatched',carrier:null,trackingNumber:null,
      dispatchedAt:'2026-12-04T10:00:00Z',deliveredAt:null},
    ],
   }]);
   const shipmentService=createPrivateMerchantShipment(config,secret,{
    ...adapters,membershipDirectory:directory,sessions:createPostgresOwnerSessionLifecycle(client),
   });
   const updateShipment=createRemoteMerchantShipment(config,secret,{
    loadSession:sessions.load,verifyCurrentAssurance:async()=>({active:true,mfaVerified:true}),invoke:shipmentService,
   });
   await db.exec('RESET ROLE');
   const refs=(await db.query<{orderId:string;allocationId:string;orderNumber:string;name:string}>(`
    SELECT o.id AS "orderId", a.id AS "allocationId", o.order_number AS "orderNumber", i.product_name AS name
    FROM commerce_orders o JOIN commerce_order_items i ON i.tenant_id=o.tenant_id AND i.order_id=o.id
    JOIN commerce_fulfilment_allocations a ON a.tenant_id=i.tenant_id AND a.order_item_id=i.id
    WHERE i.product_name IN ('Still packing','Parcel two')`)).rows;
   await db.exec('SET ROLE zayvi_app');
   const own=refs.find(r=>r.orderNumber==='ZV-SELLER-ORDER'&&r.name==='Still packing')!;
   const other=refs.find(r=>r.orderNumber==='ZV-OTHER-STORE'&&r.name==='Still packing')!;
   const secondParcel=refs.find(r=>r.orderNumber==='ZV-SELLER-ORDER'&&r.name==='Parcel two')!;
   const dispatchDetails={action:'dispatch',carrier:'Own delivery',trackingNumber:'HANDOVER-42'} as const;
   const deliveryDetails={action:'deliver',carrier:null,trackingNumber:null} as const;
   await admin(`UPDATE stores SET status='active' WHERE id='${storeId}'`);
   await assert.rejects(updateShipment(token,{...own,...dispatchDetails}),OwnerOperationUnavailable);
   await assert.rejects(updateShipment(token,{...other,...dispatchDetails}),OwnerOperationUnavailable);
   await admin(`
    UPDATE commerce_orders SET source='storefront', payment_status='pending' WHERE id='${own.orderId}';
    UPDATE commerce_fulfilment_allocations SET reservation_status='reserved' WHERE id='${own.allocationId}';
    UPDATE commerce_inventory_levels SET reserved=1 WHERE id=(
      SELECT inventory_level_id FROM commerce_fulfilment_allocations WHERE id='${own.allocationId}');
   `);
   await assert.rejects(updateShipment(token,{...own,...dispatchDetails}),OwnerOperationUnavailable);
   await admin(`UPDATE commerce_orders SET payment_status='paid' WHERE id='${own.orderId}'`);
   assert.equal((await orders(token)).find(order => order.orderNumber === 'ZV-SELLER-ORDER')!.shipments?.find(row=>row.productName==='Still packing')?.nextAction,'dispatch');
   await assert.rejects(updateShipment(token,{...own,...deliveryDetails}),OwnerOperationUnavailable);
   assert.equal(await updateShipment(token,{...own,...dispatchDetails}),true);
   assert.equal(await updateShipment(token,{...own,...dispatchDetails}),true);
   const afterDispatch=(await orders(token)).find(order => order.orderNumber === 'ZV-SELLER-ORDER')!;
   assert.equal(afterDispatch.shipments?.find(row=>row.productName==='Still packing')?.trackingNumber,'HANDOVER-42');
   assert.equal(afterDispatch.shipments?.find(row=>row.productName==='Still packing')?.nextAction,'deliver');
   assert.equal(await updateShipment(token,{...own,...deliveryDetails}),true);
   assert.equal((await orders(token)).find(order => order.orderNumber === 'ZV-SELLER-ORDER')!.fulfilmentStatus,'processing');
   assert.equal(await updateShipment(token,{...secondParcel,...deliveryDetails}),true);
   assert.equal(await updateShipment(token,{...secondParcel,...deliveryDetails}),true);
   assert.equal((await orders(token)).find(order => order.orderNumber === 'ZV-SELLER-ORDER')!.fulfilmentStatus,'fulfilled');
   await db.exec('RESET ROLE');
   try {
    const movement=await db.query(`SELECT m.quantity_delta, m.reserved_delta, m.actor, l.on_hand, l.reserved
      FROM commerce_inventory_movements m JOIN commerce_inventory_levels l
        ON l.tenant_id=m.tenant_id AND l.id=m.inventory_level_id
      WHERE m.reference_id=$1`,[own.allocationId]);
    assert.deepEqual(movement.rows,[{quantity_delta:-1,reserved_delta:-1,actor:`merchant:${member}`,on_hand:9,reserved:0}]);
   } finally { await db.exec('SET ROLE zayvi_app'); }
   const purchaseService=createPrivateMerchantSupplierPurchase(config,secret,{
    ...adapters,membershipDirectory:directory,sessions:createPostgresOwnerSessionLifecycle(client),
   });
   const recordPurchase=createRemoteMerchantSupplierPurchase(config,secret,{
    loadSession:sessions.load,verifyCurrentAssurance:async()=>({active:true,mfaVerified:true}),invoke:purchaseService,
   });
   await admin(`
    INSERT INTO commerce_orders (tenant_id,store_id,order_number,market_code,currency_code,order_status,
      payment_status,customer_name,customer_email,subtotal,total,source)
    VALUES ('${tenantId}','${storeId}','ZV-MERCHANT-SUPPLIER','GB','GBP','confirmed','paid',
      'Fixture customer','supplier-order@example.test',15,15,'storefront');
    INSERT INTO commerce_order_items(id,tenant_id,order_id,tenant_catalogue_product_id,product_id,
      product_name,quantity,unit_price,line_total,currency_code)
    SELECT '62000000-0000-4000-8000-000000000002',o.tenant_id,o.id,p.id,p.product_id,
      'Supplier purchase fixture',1,15,15,'GBP'
    FROM commerce_orders o JOIN tenant_catalogue_products p ON p.tenant_id=o.tenant_id AND p.store_id=o.store_id
    WHERE o.order_number='ZV-MERCHANT-SUPPLIER' ORDER BY p.id LIMIT 1;
   `);
   const itemId='62000000-0000-4000-8000-000000000002';
   const purchase={itemId,reference:'SUPPLIER-42'};
   await assert.rejects(recordPurchase(token,purchase),OwnerOperationUnavailable);
   await admin(`
    UPDATE tenant_catalogue_products SET listing_overrides=listing_overrides || '{
      "fulfilment":"supplier_fulfilled",
      "supplier":{"url":"https://example.test/product","variant":"QA-1","itemCost":"9.00","shipping":"1.00"}
    }'::jsonb WHERE id=(SELECT tenant_catalogue_product_id FROM commerce_order_items WHERE id='${itemId}');
    UPDATE commerce_orders SET source='preview' WHERE order_number='ZV-MERCHANT-SUPPLIER';
   `);
   await assert.rejects(recordPurchase(token,purchase),OwnerOperationUnavailable);
   await admin(`UPDATE commerce_orders SET source='storefront' WHERE order_number='ZV-MERCHANT-SUPPLIER'`);
   assert.equal(await recordPurchase(token,purchase),true);
   assert.equal(await recordPurchase(token,purchase),true);
   await assert.rejects(recordPurchase(token,{...purchase,reference:'SUPPLIER-43'}),OwnerOperationUnavailable);
   const savedOrder=(await orders(token)).find(order=>order.orderNumber==='ZV-MERCHANT-SUPPLIER')!;
   assert.equal(savedOrder.fulfilmentStatus,'unfulfilled');
   assert.deepEqual(savedOrder.supplierPurchases,[{...purchase,name:'Supplier purchase fixture',quantity:1}]);
   await admin(`UPDATE stores SET status='draft' WHERE id='${storeId}'`);
   await sessions.revoke(token);
   await assert.rejects(orders(token),OwnerOperationUnavailable);
  });
  await t.test('seller sourcing isolates stores and lets named sourcing staff send an auditable offer',async()=>{
   await admin("CREATE ROLE zayvi_merchant_registrar NOLOGIN NOBYPASSRLS");
   await admin(readFileSync("database/migrations/0033_merchant_sourcing.sql","utf8"));
   const merchant=createPrivateMerchantSourcing(config,secret,{
    ...adapters,membershipDirectory:directory,sessions:createPostgresOwnerSessionLifecycle(client),
   });
   const seller=createRemoteMerchantSourcing(config,secret,{
    loadSession:sessions.load,verifyCurrentAssurance:async()=>({active,mfaVerified}),
    invoke:event=>event.operation==="merchant.sourcing.read"?merchant.read(event):merchant.write(event),
   });
   const staffService=createPrivateStaffSourcing(secret,{connect:async()=>client});
   const staff=createRemoteStaffSourcing(secret,async event=>{
    await db.exec("RESET ROLE; SET ROLE zayvi_merchant_registrar");
    try {return await staffService(event);} finally {await db.exec("RESET ROLE; SET ROLE zayvi_app");}
   });
   const sourcing={subject,name:"Sourcing colleague",role:"sourcing"} as const;
   const viewer={...sourcing,role:"viewer"} as const;
   const ops={...sourcing,subject:"89999999-9999-4999-9999-999999999999",role:"operations"} as const;
   const owner={...sourcing,role:"owner"} as const;
   const requestId="b8888888-8888-4888-8888-888888888888";
   const candidateId="a8888888-8888-4888-8888-888888888888";
   const token=await login();
   const request={action:"request",id:requestId,product:"Canvas bags",details:"Black, 20 units",market:"GB",budgetMinor:1500} as const;
   assert.equal(await seller.write(token,request),true);
   assert.equal(await seller.write(token,request),true);
   assert.equal((await seller.read(token)).length,1);
   assert.equal(await seller.write(token,{action:"accept",id:requestId,price:"20"}),false);
   // An application transaction for a different tenant cannot see the request.
   await db.exec("BEGIN");
   try {
    await db.query("SELECT set_config('app.tenant_id',$1,true)",[candidateId]);
    assert.deepEqual((await db.query("SELECT id FROM public.merchant_sourcing_requests")).rows,[]);
   } finally {await db.exec("ROLLBACK");}
   await assert.rejects(staff(viewer,{action:"list"}),/access denied/);
   await assert.rejects(staff(ops,{action:"read",id:requestId}),/access denied/);
   const offer={candidateId,name:"Black canvas bag",category:"Bags",supplier:"Fitted",landedMinor:1250,minimumUnits:20,leadDays:5,terms:"Stock confirmed"};
   assert.equal(await staff(sourcing,{action:"offer",id:requestId,offer:{...offer,landedMinor:1600}}),false);
   assert.equal(await staff(sourcing,{action:"offer",id:requestId,offer}),true);
   assert.equal(await staff(sourcing,{action:"decline",id:requestId,note:"Retry"}),false);
   assert.equal((await seller.read(token))[0].offer?.supplier,"Fitted");
   assert.equal(await seller.write(token,{action:"accept",id:requestId,price:"22.50"}),true);
   assert.equal(await seller.write(token,{action:"accept",id:requestId,price:"25"}),true);
   const accepted=(await seller.read(token))[0];
   assert.equal(accepted.status,"accepted");
   assert.ok(accepted.draftId);
   await db.exec("RESET ROLE");
   try {
    const products=await db.query(`SELECT tcp.id, status, name, customer_price FROM tenant_catalogue_products tcp
     JOIN catalogue_products p ON p.id=tcp.product_id JOIN tenant_product_markets m ON m.tenant_catalogue_product_id=tcp.id
     WHERE tcp.store_id=$1 AND p.name='Black canvas bag'`,[storeId]);
    assert.deepEqual(products.rows,[{id:accepted.draftId,status:"draft",name:"Black canvas bag",customer_price:"22.5000"}]);
   } finally {await db.exec("SET ROLE zayvi_app");}
   const task={action:"task.review",taskKey:"return:"+candidateId,note:"Confirmed the parcel was received"} as const;
   await assert.rejects(staff(viewer,task),/access denied/);
   await assert.rejects(staff(sourcing,task),/access denied/);
   assert.equal(await staff(ops,task),true);
   assert.equal(await staff(ops,{...task,note:"Duplicate submit"}),true);
   const audit=await staff(owner,{action:"task.list"});
   assert.ok(Array.isArray(audit));
   assert.equal(audit.length,1);
   assert.equal(audit[0].actor,ops.subject);
   assert.equal(audit[0].note,task.note);
   assert.deepEqual(await staff(sourcing,{action:"task.list"}),[]);
  });
  await t.test('Preview returns enforce the sequence and reconcile only the matching full sandbox payments',async()=>{
   const service=createPrivateMerchantTestReturn(config,secret,{
    ...adapters,membershipDirectory:directory,sessions:createPostgresOwnerSessionLifecycle(client),
   });
   const update=createRemoteMerchantTestReturn(config,secret,{
    loadSession:sessions.load,verifyCurrentAssurance:async()=>({active:true,mfaVerified:true}),invoke:service,
   });
   const orders=createRemoteMerchantOrders(config,secret,{
    loadSession:sessions.load,verifyCurrentAssurance:async()=>({active:true,mfaVerified:true}),
    invoke:createPrivateMerchantOrders(config,secret,{...adapters,membershipDirectory:directory,sessions:createPostgresOwnerSessionLifecycle(client)}),
   });
   const token=await login();
   const reference='SQ-TEST-11111111111111111111111111111111';
   const other='SQ-TEST-22222222222222222222222222222222';
   await admin(`
    INSERT INTO commerce_orders (tenant_id,store_id,order_number,market_code,currency_code,order_status,
      payment_status,fulfilment_status,customer_name,customer_email,subtotal,total,source)
    VALUES
      ('${tenantId}','${storeId}','${reference}','GB','GBP','confirmed','paid','unfulfilled','Sandbox','test@example.invalid',43.94,43.94,'preview'),
      ('${tenantId}','62000000-0000-4000-8000-000000000001','${other}','GB','GBP','confirmed','paid','unfulfilled','Sandbox','test@example.invalid',43.94,43.94,'preview');
    INSERT INTO commerce_payment_attempts (tenant_id,order_id,provider,provider_reference,idempotency_key,amount,currency_code,status,provider_payload)
    SELECT tenant_id,id,'square','sq-test-payment-'||order_number,'payment-'||order_number,total,currency_code,'captured','{"mode":"sandbox","squareOrderId":"sq-test-order"}'
    FROM commerce_orders WHERE order_number IN ('${reference}','${other}');
    UPDATE commerce_payment_connections SET external_connection_id='kc_ola', status='active' WHERE store_id='${storeId}' AND platform='kredal' AND metadata->>'mode'='test';
   `);
   await assert.rejects(update(token,{reference:other,action:'dispatch'}),OwnerOperationUnavailable);
   assert.deepEqual(await orders(token,other),[]);
   await assert.rejects(async()=>orders(token,'../bad'),OwnerOperationUnavailable);
   const nigeria=(await orders(token)).find(order=>order.testVariants?.some(v=>v.sku==='NG-SHOE-42'));
   assert.ok(nigeria);
   for(const number of [reference,nigeria.orderNumber]){
    await assert.rejects(update(token,{reference:number,action:'read-refund'}),OwnerOperationUnavailable);
    await assert.rejects(update(token,{reference:number,action:'restock'}),OwnerOperationUnavailable);
    await assert.rejects(update(token,{reference:number,action:'deliver'}),OwnerOperationUnavailable);
    for(const action of ['dispatch','deliver','request','approve','receive'] as const){
     assert.equal(await update(token,{reference:number,action}),true);
     assert.equal(await update(token,{reference:number,action}),true);
    }
    const target=await update(token,{reference:number,action:'read-refund'});
    assert.ok(target!==true);
    assert.equal(target.amountMinor, number===reference?4394:365375);
    await assert.rejects(update(token,{reference:number,action:'record-refund',amountMinor:target.amountMinor-1}),OwnerOperationUnavailable);
    const refund={reference:number,action:'record-refund',amountMinor:target.amountMinor,refundId:'test-refund-reference'} as const;
    assert.equal(await update(token,refund),true);
    assert.equal(await update(token,refund),true);
    const [order,...others]=await orders(token,number);
    assert.equal(others.length,0);
    assert.equal(order?.orderNumber,number);
    assert.equal(order?.testReturn?.step,'refund');
    assert.equal(Object.keys(order.testReturn?.events ?? {}).length,6);
    assert.ok(order.testReturn?.events?.deliver && order.testReturn?.events?.refund);
    assert.equal(order?.testReturn?.refundId,'test-refund-reference');
    assert.equal(order?.paymentStatus,'refunded');
    assert.equal(order?.fulfilmentStatus,'unfulfilled');
    if(number===reference){
     assert.equal(order?.testRestockAvailable,undefined);
     await assert.rejects(update(token,{reference:number,action:'restock'}),OwnerOperationUnavailable);
    } else {
     const checkRestockedUnit=()=>adapters.transactions.withTenantTransaction(tenantId,()=>adapters.withTenantClient(tenantId,async scoped=>{
      const {rows:[saved]}=await scoped.query(`SELECT
        setup_profile->'merchantKredalTestHistory'->$2::text->'checkout'->>'productId' AS "productId"
        FROM stores WHERE id=$1`,[storeId,number]);
      assert.ok(typeof saved?.productId==='string');
      const scope={tenantId,storeId}, market='NG' as const;
      const attempt='zayvi-test-88888888-8888-4888-8888-888888888888';
      const result=await holdPreviewStock(scoped,scope,{market,productId:saved.productId,sku:'NG-SHOE-42',reference:attempt},1);
      if(result.state==='held') await finishPreviewStock(scoped,scope,attempt,{market});
      return result.state;
     }));
     assert.equal(order?.testRestockAvailable,true);
     assert.equal(await checkRestockedUnit(),'unavailable');
     assert.equal(await update(token,{reference:number,action:'restock'}),true);
     assert.equal(await checkRestockedUnit(),'held');
     const [restocked]=await orders(token,number);
     assert.ok(restocked?.testReturn?.restockedAt);
     assert.equal(restocked?.testRestockAvailable,undefined);
     assert.equal(restocked?.paymentStatus,'refunded');
     assert.equal(await update(token,{reference:number,action:'restock'}),true);
     assert.deepEqual((await orders(token,number))[0],restocked);
    }
   }
  });
  await t.test('a proof that expires while database access is checked cannot execute the data read',async()=>{
   const token=await login();await remote(token);assert(last);const originalNow=Date.now;
   const delayed=createPrivateOwnerStoreSummary(config,secret,{...adapters,membershipDirectory:directory,sessions:createPostgresOwnerSessionLifecycle(client),
    stores:{async findStore(tenant,store){const found=await adapters.stores.findStore(tenant,store);Date.now=()=>originalNow()+16000;return found;}}});
   queries.length=0;try{await assert.rejects(delayed(last),OwnerOperationUnavailable);}finally{Date.now=originalNow;}
   assert(!queries.some(sql=>sql.startsWith('SELECT id,name,slug,status')));assert.equal(queries.at(-1),'ROLLBACK');
  });
 }finally{await db.close();}
});
test('summary boundary denies invalid configuration, absent sessions and forged result fields',async()=>{
 const secret=randomBytes(32),now=Math.floor(Date.now()/1000),session={tenantId,storeId,membershipId:member,issuer:providerIssuer,subject,role:'owner',authenticationTime:now-10,providerSessionId:'s',providerTokenId:'t',expiresAt:now+600};
 let calls=0;const deps={loadSession:async()=>session,verifyCurrentAssurance:async()=>({active:true,mfaVerified:true}),invoke:async()=>{calls++;return {version:1,ok:true,store:{id:storeId,name:'Hammy',slug:'hammy',status:'draft'}};}};
 assert.throws(()=>createRemoteOwnerStoreSummary({...config,deployment:'production'},secret,deps));
 assert.throws(()=>createRemoteOwnerStoreSummary(config,new Uint8Array(1),deps));
 const remote=createRemoteOwnerStoreSummary(config,secret,deps);await assert.rejects(remote(undefined),OwnerOperationUnavailable);assert.equal(calls,0);
 const token=randomBytes(32).toString('base64url');await assert.rejects(createRemoteOwnerStoreSummary(config,secret,{...deps,loadSession:async()=>null})(token),OwnerOperationUnavailable);
 for(const store of [{id:storeId,name:'Hammy',slug:'hammy',status:['active']},{id:storeId,name:'Hammy',slug:'hammy',status:'active',role:'owner'},
  {id:tenantId,name:'Other',slug:'other',status:'active'}]){
  await assert.rejects(createRemoteOwnerStoreSummary(config,secret,{...deps,invoke:async()=>({version:1,ok:true,store})})(token),OwnerOperationUnavailable);
 }
});
