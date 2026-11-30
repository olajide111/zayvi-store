import {createHash,createHmac} from 'node:crypto';
import {SignJWT,jwtVerify} from 'jose';
import {createOwnerSessionAccess} from './owner-session-access';
import {validateOwnerLifecycleConfig,validateOwnerProviderConfig,validateStoredOwnerSession,type OwnerLifecycleConfig} from './owner-session-lifecycle-rpc';
import type {StoredOwnerSession,OwnerSessionLifecycleStore} from './owner-sessions';
import type {createStoreDatabaseAdapters,StoreDatabaseClient} from './store-database';
import type {StoreRequestContext} from './store-access';
import type {TenantPermission} from './tenant-permissions';
import {parseMerchantFirstProduct,type MerchantFirstProduct} from './merchant-first-product';
import {createFirstMerchantProduct,readFirstMerchantProduct} from './merchant-first-product-db';
import type {TenantMembershipDirectory} from './tenant-access';
export type OwnerStoreSummary={id:string;name:string;slug:string;status:'draft'|'active'};
export type OwnerSummaryRequest={version:1;operation:'owner.store.summary';proof:string};
export type MerchantSummaryRequest={version:1;operation:'merchant.store.summary';proof:string};
type MerchantSummaryConfig=Pick<OwnerLifecycleConfig,'deployment'|'providerIssuer'>;
export class OwnerOperationUnavailable extends Error{constructor(){super('Owner store operation is unavailable.');this.name='OwnerOperationUnavailable';}}
export type MerchantProductRequest={version:1;operation:'merchant.product.first.read'|'merchant.product.first.create';proof:string};
type ProductOperation=MerchantProductRequest['operation'];
type StoreOperation=OwnerSummaryRequest['operation']|MerchantSummaryRequest['operation']|ProductOperation;
const ownerProtocol={operation:'owner.store.summary',issuer:'urn:zayvi:preview:owner-web',audience:'urn:zayvi:preview:owner-store',typ:'zayvi-owner-store-read+jwt'} as const;
const merchantProtocol={operation:'merchant.store.summary',issuer:'urn:zayvi:preview:merchant-store-web',audience:'urn:zayvi:preview:merchant-store-db',typ:'zayvi-merchant-store-read+jwt'} as const;
const productReadProtocol={operation:'merchant.product.first.read',issuer:merchantProtocol.issuer,audience:merchantProtocol.audience,typ:'zayvi-first-product-read+jwt'} as const;
const productCreateProtocol={...productReadProtocol,operation:'merchant.product.first.create',typ:'zayvi-first-product-create+jwt'} as const;
type Protocol<T extends StoreOperation>={operation:T;issuer:string;audience:string;typ:string};
type SummaryMode={issuer:string;bind(tenantId:unknown,storeId:unknown):OwnerLifecycleConfig;acceptsRole(role:string):boolean;key:Buffer};

const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).length===keys.length&&keys.every(key=>Object.hasOwn(v,key));
const text=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length>0&&v.length<=max&&v.trim()===v;
function fixedStore(input:OwnerLifecycleConfig,secret:Uint8Array):SummaryMode {
 const config=validateOwnerLifecycleConfig(input);
 if(secret.byteLength!==32)throw new OwnerOperationUnavailable();
 return {issuer:config.providerIssuer,key:Buffer.from(secret),acceptsRole:()=>true,bind(tenantId,storeId){
  if(tenantId!==config.tenantId||storeId!==config.storeId)throw new OwnerOperationUnavailable();
  return config;
 }};
}

function registeredMerchantStore(input:MerchantSummaryConfig,secret:Uint8Array,purpose='store-summary'):SummaryMode {
 const {deployment,providerIssuer}=input;
 const bind=(tenantId:unknown,storeId:unknown)=>validateOwnerLifecycleConfig({
  deployment,providerIssuer,tenantId:typeof tenantId==='string'?tenantId:'',storeId:typeof storeId==='string'?storeId:'',
 });
 validateOwnerProviderConfig(input);
 if(secret.byteLength!==32)throw new OwnerOperationUnavailable();
 // Derive separate keys for store summaries and each catalogue operation.
 const key=createHmac('sha256',secret).update('zayvi:preview:merchant:'+purpose+':v1').digest();
 return {issuer:providerIssuer,key,bind,acceptsRole:role=>role==='owner'};
}
function summary(value:unknown,config:Pick<OwnerLifecycleConfig,'storeId'>):OwnerStoreSummary{
 if(!record(value)||!exact(value,['id','name','slug','status'])||value.id!==config.storeId||!text(value.name,512)||!text(value.slug,256)||typeof value.status!=='string'||!['draft','active'].includes(value.status))throw new OwnerOperationUnavailable();
 return {...value} as OwnerStoreSummary;
}
/** Every web operation requires current provider and MFA verification before issuing a proof. */
type RemoteDependencies<T extends StoreOperation>={
 loadSession(token:string):Promise<StoredOwnerSession|null>;
 verifyCurrentAssurance(session:StoredOwnerSession, sessionToken:string):Promise<{active:boolean;mfaVerified:boolean}>;
 invoke(request:{version:1;operation:T;proof:string}):Promise<unknown>;
};
export function createRemoteOwnerStoreSummary(input:OwnerLifecycleConfig,secret:Uint8Array,dependencies:RemoteDependencies<'owner.store.summary'>){
 return createRemoteStoreOperation(fixedStore(input,secret),ownerProtocol,dependencies,summary);
}
export function createRemoteMerchantStoreSummary(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:RemoteDependencies<'merchant.store.summary'>){
 return createRemoteStoreOperation(registeredMerchantStore(input,secret),merchantProtocol,dependencies,summary);
}

export function createRemoteMerchantFirstProduct(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:RemoteDependencies<ProductOperation>){
 const read = createRemoteStoreOperation(registeredMerchantStore(input,secret,'first-product-read'),productReadProtocol,dependencies,value=>value===null?null:checkedProduct(value));
 const create = createRemoteStoreOperation(registeredMerchantStore(input,secret,'first-product-create'),productCreateProtocol,dependencies,checkedProduct);
 return {read,create:(token:string,product:MerchantFirstProduct)=>create(token,checkedProduct(product))};
}

function checkedProduct(value:unknown){
 const product=parseMerchantFirstProduct(value);
 if(!product)throw new OwnerOperationUnavailable();
 return product;
}

function createRemoteStoreOperation<T extends StoreOperation, R>(
 mode:SummaryMode,protocol:Protocol<T>,dependencies:RemoteDependencies<T>,parse:(value:unknown,config:OwnerLifecycleConfig)=>R,
){
 const {operation,issuer,audience,typ}=protocol, {key}=mode;
 const resultKey=operation==='merchant.product.first.read'||operation==='merchant.product.first.create'?'product':'store';
 return async(token:string|undefined,product?:MerchantFirstProduct):Promise<R>=>{try{
  if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token))throw new OwnerOperationUnavailable();
  const session=validateStoredOwnerSession(await dependencies.loadSession(token));
  if(session.issuer!==mode.issuer||!mode.acceptsRole(session.role))throw new OwnerOperationUnavailable();
  const config=mode.bind(session.tenantId,session.storeId);
  const assurance=await dependencies.verifyCurrentAssurance({...session}, token);
  if(assurance.active!==true||assurance.mfaVerified!==true)throw new OwnerOperationUnavailable();
  const now=Math.floor(Date.now()/1000),sessionHash=createHash('sha256').update(token).digest('hex');
  const proof=await new SignJWT({operation,session_hash:sessionHash,tenant:config.tenantId,store:config.storeId,provider_issuer:session.issuer,
   auth_time:session.authenticationTime,provider_session:session.providerSessionId,provider_token:session.providerTokenId,session_exp:session.expiresAt,mfa:true, ...(product ? {product} : {})})
   .setProtectedHeader({alg:'HS256',typ}).setIssuer(issuer).setAudience(audience).setSubject(session.subject).setIssuedAt(now).setExpirationTime(Math.min(now+15,session.expiresAt)).sign(key);
  const reply=await dependencies.invoke({version:1,operation,proof});
  if(!record(reply)||!exact(reply,['version','ok',resultKey])||reply.version!==1||reply.ok!==true)throw new OwnerOperationUnavailable();
  return parse(reply[resultKey],config);
 }catch{throw new OwnerOperationUnavailable();}};
}
type Database=ReturnType<typeof createStoreDatabaseAdapters>;
/** The private IAM-only service rechecks membership, store and session activity in the data transaction. */
type PrivateDependencies=Database&{sessions:OwnerSessionLifecycleStore;membershipDirectory:TenantMembershipDirectory};
export function createPrivateOwnerStoreSummary(input:OwnerLifecycleConfig,secret:Uint8Array,dependencies:PrivateDependencies){
 return createPrivateStoreOperation(fixedStore(input,secret),ownerProtocol,dependencies,readStoreSummary);
}
export function createPrivateMerchantStoreSummary(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:PrivateDependencies){
 return createPrivateStoreOperation(registeredMerchantStore(input,secret),merchantProtocol,dependencies,readStoreSummary);
}

export function createPrivateMerchantFirstProduct(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:PrivateDependencies){
 const read = createPrivateStoreOperation(registeredMerchantStore(input,secret,'first-product-read'),productReadProtocol,dependencies,readFirstMerchantProduct);
 const create = createPrivateStoreOperation(registeredMerchantStore(input,secret,'first-product-create'),productCreateProtocol,dependencies,
  (client,context,product)=>createFirstMerchantProduct(client,context,checkedProduct(product)));
 return {read,create};
}

async function readStoreSummary(client:StoreDatabaseClient,context:StoreRequestContext){
 const {rows}=await client.query('SELECT id,name,slug,status FROM public.stores WHERE tenant_id=$1::uuid AND id=$2::uuid',[context.tenantId,context.store.id]);
 if(rows.length!==1)throw new OwnerOperationUnavailable();
 return summary(rows[0],{storeId:context.store.id});
}

function createPrivateStoreOperation<R>(
 mode:SummaryMode,protocol:Protocol<StoreOperation>,dependencies:PrivateDependencies,
 execute:(client:StoreDatabaseClient,context:StoreRequestContext,product?:MerchantFirstProduct)=>Promise<R>,
){
 const writes=protocol.operation==='merchant.product.first.create';
 const catalogue=writes||protocol.operation==='merchant.product.first.read';
 const permission:TenantPermission=writes?'catalogue.write':catalogue?'catalogue.read':'store.read';
 const {operation,issuer,audience,typ}=protocol, {key}=mode;
 return async(request:unknown)=>{try{
  if(!record(request)||!exact(request,['version','operation','proof'])||request.version!==1||request.operation!==operation||!text(request.proof,8192))throw new OwnerOperationUnavailable();
  const {payload}=await jwtVerify(request.proof,key,{issuer,audience,typ,algorithms:['HS256'],maxTokenAge:15,
   requiredClaims:['iat','exp','sub','operation','session_hash','tenant','store','provider_issuer','auth_time','provider_session','provider_token','session_exp','mfa']});
  const issuedAt=Number(payload.iat),expiresAt=Number(payload.exp);
  if(!exact(payload,['iss','aud','sub','iat','exp','operation','session_hash','tenant','store','provider_issuer','auth_time','provider_session','provider_token','session_exp','mfa',...(writes?['product']:[])])||
   payload.aud!==audience||payload.operation!==operation||payload.provider_issuer!==mode.issuer||payload.mfa!==true||
   typeof payload.session_hash!=='string'||!/^[a-f0-9]{64}$/.test(payload.session_hash)||!Number.isSafeInteger(payload.iat)||!Number.isSafeInteger(payload.exp)||
   issuedAt>Math.floor(Date.now()/1000)||expiresAt>issuedAt+15)throw new OwnerOperationUnavailable();
  const config=mode.bind(payload.tenant,payload.store);
  const access=createOwnerSessionAccess(config,{
   ...dependencies,
   sessions:{async load(hash){
     if(!hash)return null;
     const session=validateStoredOwnerSession(await dependencies.sessions.loadHash(hash));
     return mode.acceptsRole(session.role)?session:null;
    },
    async isActive(tenantId,hash){return dependencies.withTenantClient(tenantId,async client=>{
     const {rows}=await client.query('SELECT zayvi_owner_auth.session_is_active($1) AS active',[hash]);return rows.length===1&&rows[0].active===true;
    });}},
   async verifyProviderSession(session){
    const matches=session.issuer===payload.provider_issuer&&session.subject===payload.sub&&session.authenticationTime===payload.auth_time&&
     session.providerSessionId===payload.provider_session&&session.providerTokenId===payload.provider_token&&session.expiresAt===payload.session_exp;
    return {active:matches,mfaVerified:matches};
   },
  });
  const product=writes?checkedProduct(payload.product):undefined;
  const result=await access(payload.session_hash,permission,context=>dependencies.withTenantClient(context.tenantId,async client=>{
   if(expiresAt<=Math.floor(Date.now()/1000))throw new OwnerOperationUnavailable();
   return execute(client,context,product);
  }));
  return {version:1,ok:true,[catalogue?'product':'store']:result};
 }catch{throw new OwnerOperationUnavailable();}};
}
