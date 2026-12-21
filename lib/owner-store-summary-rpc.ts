import { sellerMarketplaceCommand, type MarketplaceReview, type SellerMarketplaceCommand } from "./marketplace-review";
import { parseHammyMerchantCatalogue, readHammyMerchantCatalogue, saveHammyMerchantListing } from './hammy-merchant-catalogue';
import { parseHammyListingEdit, type HammyListingEdit } from './hammy-merchant-listing-edit';
import { readSellerMarketplaceReviews, writeSellerMarketplaceReview } from "./marketplace-review-db";
import {parseProductVideoLink} from "./product-video";
import { parseSellerSourceCommand, sourcingPage, type SellerSourceCommand, type SourceRequest } from "./merchant-sourcing";
import { readSellerSourcing, writeSellerSourcing } from "./merchant-sourcing-db";
import { parseTestRefundTarget, parseTestReturnCommand, type TestReturnCommand } from "./merchant-test-return";
import { updateMerchantTestReturn } from "./merchant-test-return-db";
import { parsePreviewVariantStockTotals, parseSquareStockCommand, parseSquareStockResult, type PreviewVariantAvailability, type PreviewVariantStockTotals, type SquareStockCommand } from "./merchant-preview-stock";
import { listMerchantDraftProductsWithPreviewStock, updateSquareStock } from "./merchant-preview-stock-db";
import { parsePreviewStockReleaseHistory } from "./merchant-preview-stock-history";
import { readPreviewStockReleaseHistory } from "./merchant-preview-stock-history-db";
import { parsePreviewStockScheduleStatus } from "./merchant-preview-stock-status";
import { readPreviewStockScheduleStatus } from "./merchant-preview-stock-status-db";
import { merchantOrderReference } from "./merchant-order-links";
import { parseMerchantSquareOrder, recordMerchantSquareOrder, type MerchantSquareOrder } from './merchant-square-orders-db';
import { listMerchantOrders, parseMerchantOrders, parseShipmentUpdate, parseSupplierPurchase, recordMerchantSupplierPurchase, updateMerchantShipment, type MerchantShipmentUpdate, type MerchantSupplierPurchase } from './merchant-orders';
import {parseMerchantPreviewCopy,type MerchantPreviewContent} from './merchant-preview-content';
import {readMerchantPreviewContent,saveMerchantPreviewContent,type PreviewContentUpdate} from './merchant-preview-content-db';
import {isMerchantCheckoutReference} from './merchant-test-checkout-confirmation';
import {parseTestCheckout,parseTestCheckoutPayment,type TestCheckoutPayment} from './merchant-test-checkout';
import { parseMerchantVariantSku, parseMerchantVariants, type MerchantVariant } from "./merchant-variants";
import {readTestCheckout,startTestCheckout,saveTestCheckoutPayment} from './merchant-test-checkout-db';
import {parseMerchantKredalConnection,type MerchantKredalConnection,type MerchantKredalSetup} from './merchant-kredal-connection';
import {readMerchantKredalSetup,saveMerchantKredalConnection} from './merchant-kredal-connection-db';
import {createHash,createHmac} from 'node:crypto';
import {SignJWT,jwtVerify} from 'jose';
import {createOwnerSessionAccess} from './owner-session-access';
import {validateOwnerLifecycleConfig,validateOwnerProviderConfig,validateStoredOwnerSession,type OwnerLifecycleConfig} from './owner-session-lifecycle-rpc';
import type {StoredOwnerSession,OwnerSessionLifecycleStore} from './owner-sessions';
import type {createStoreDatabaseAdapters,StoreDatabaseClient} from './store-database';
import type {StoreRequestContext} from './store-access';
import type {TenantPermission} from './tenant-permissions';
import {parseMerchantBrand,parseMerchantCheckoutProduct,parseMerchantFirstProduct,parseSupplierSource,type MerchantFirstProduct,type MerchantSupplierSource} from './merchant-first-product';
import {parseMerchantCategory,parseMerchantSalesChannel,type MerchantSalesChannel} from "./merchant-first-product";
import {addMerchantDraftProduct,createFirstMerchantProduct,editMerchantDraftDescription,readFirstMerchantProduct} from './merchant-first-product-db';
import {parseDeliveryUpdate,parseDeliveryMarket,parseMerchantDelivery,type DeliveryUpdate,type MerchantDelivery} from './merchant-delivery';
import {readMerchantDelivery,saveMerchantDelivery} from './merchant-delivery-db';
import type {TenantMembershipDirectory} from './tenant-access';
export type OwnerStoreSummary={id:string;name:string;slug:string;status:'draft'|'active'};
export type OwnerSummaryRequest={version:1;operation:'owner.store.summary';proof:string};
export type MerchantSummaryRequest={version:1;operation:'merchant.store.summary';proof:string};
type MerchantSummaryConfig=Pick<OwnerLifecycleConfig,'deployment'|'providerIssuer'>;
export class OwnerOperationUnavailable extends Error{constructor(){super('Owner store operation is unavailable.');this.name='OwnerOperationUnavailable';}}
export type MerchantProductRequest={version:1;operation:'merchant.product.first.read'|'merchant.product.first.create'|'merchant.product.list'|'merchant.product.stock-history'|'merchant.product.stock-schedule'|'merchant.product.hammy.read'|'merchant.product.hammy.save'|'merchant.product.add'|'merchant.product.describe'|'merchant.marketplace.read'|'merchant.marketplace.write';proof:string};
export type MerchantDeliveryRequest={version:1;operation:'merchant.delivery.read'|'merchant.delivery.save';proof:string};
type DeliveryOperation=MerchantDeliveryRequest['operation'];
type ProductOperation=MerchantProductRequest['operation'];
export type MerchantKredalRequest={version:1;operation:'merchant.kredal.read'|'merchant.kredal.save';proof:string};
type KredalOperation=MerchantKredalRequest['operation'];
export type MerchantTestCheckoutRequest={version:1;operation:'merchant.checkout.read'|'merchant.checkout.start'|'merchant.checkout.restart'|'merchant.checkout.save';proof:string};
type CheckoutOperation=MerchantTestCheckoutRequest['operation'];
export type MerchantContentRequest={version:1;operation:'merchant.content.read'|'merchant.content.save';proof:string};
type ContentOperation=MerchantContentRequest['operation'];
export type MerchantOrdersRequest={version:1;operation:'merchant.orders.list'|'merchant.orders.shipment'|'merchant.orders.supplier.record'|'merchant.orders.square.record'|'merchant.orders.test-return'|'merchant.orders.square-stock';proof:string};
export type MerchantSourcingRequest={version:1;operation:'merchant.sourcing.read'|'merchant.sourcing.write';proof:string};
type SourcingOperation=MerchantSourcingRequest['operation'];
type StoreOperation=SourcingOperation|MerchantOrdersRequest['operation']|ContentOperation|OwnerSummaryRequest['operation']|MerchantSummaryRequest['operation']|ProductOperation|DeliveryOperation|KredalOperation|CheckoutOperation;
const ownerProtocol={operation:'owner.store.summary',issuer:'urn:zayvi:preview:owner-web',audience:'urn:zayvi:preview:owner-store',typ:'zayvi-owner-store-read+jwt'} as const;
const merchantProtocol={operation:'merchant.store.summary',issuer:'urn:zayvi:preview:merchant-store-web',audience:'urn:zayvi:preview:merchant-store-db',typ:'zayvi-merchant-store-read+jwt'} as const;
const ordersProtocol={...merchantProtocol,operation:'merchant.orders.list',typ:'zayvi-merchant-orders-list+jwt',resultKey:'orders',inputKey:'orderReference',optionalInput:true,permission:'orders.read'} as const;
const squareOrderProtocol={...ordersProtocol,operation:'merchant.orders.square.record',typ:'zayvi-merchant-square-order+jwt',resultKey:'squareOrder',inputKey:'squareOrder',optionalInput:false,permission:'finance.manage',lockStore:true} as const;
const squareStockProtocol={...squareOrderProtocol,operation:'merchant.orders.square-stock',typ:'zayvi-preview-square-stock+jwt',
 resultKey:'squareStock',inputKey:'squareStock',lockStore:true} as const;
const testReturnProtocol={...ordersProtocol,operation:'merchant.orders.test-return',typ:'zayvi-merchant-test-return+jwt',
 resultKey:'testReturn',inputKey:'testReturn',optionalInput:false,permission:'finance.manage',lockStore:true} as const;
const shipmentProtocol={...ordersProtocol,operation:'merchant.orders.shipment',typ:'zayvi-merchant-orders-shipment+jwt',
 resultKey:'shipment',inputKey:'shipment',optionalInput:false,permission:'orders.manage',lockStore:true} as const;
const supplierPurchaseProtocol={...shipmentProtocol,operation:'merchant.orders.supplier.record',typ:'zayvi-merchant-supplier-purchase+jwt',
 resultKey:'supplierPurchase',inputKey:'supplierPurchase'} as const;
const productReadProtocol={operation:'merchant.product.first.read',issuer:merchantProtocol.issuer,audience:merchantProtocol.audience,typ:'zayvi-first-product-read+jwt', resultKey:'product', permission:'catalogue.read'} as const;
const productCreateProtocol={...productReadProtocol,operation:'merchant.product.first.create',typ:'zayvi-first-product-create+jwt', inputKey:'product', permission:'catalogue.write'} as const;
const productListProtocol={...productReadProtocol,operation:'merchant.product.list',typ:'zayvi-catalogue-list+jwt'} as const;
const productStockHistoryProtocol={...productReadProtocol,operation:'merchant.product.stock-history',typ:'zayvi-catalogue-stock-history+jwt',inputKey:'product'} as const;
const productStockScheduleProtocol={...productReadProtocol,operation:'merchant.product.stock-schedule',typ:'zayvi-catalogue-stock-schedule+jwt'} as const;
const hammyCatalogueProtocol={...productReadProtocol,operation:'merchant.product.hammy.read',typ:'zayvi-hammy-catalogue-read+jwt'} as const;
const hammyCatalogueSaveProtocol={...productCreateProtocol,operation:'merchant.product.hammy.save',typ:'zayvi-hammy-catalogue-save+jwt'} as const;
const productAddProtocol={...productCreateProtocol,operation:'merchant.product.add',typ:'zayvi-catalogue-add+jwt'} as const;
const sellerMarketplaceRead={...productReadProtocol,operation:'merchant.marketplace.read',typ:'zayvi-seller-marketplace-read+jwt'} as const;
const sellerMarketplaceWrite={...productCreateProtocol,operation:'merchant.marketplace.write',typ:'zayvi-seller-marketplace-write+jwt'} as const;
const productDescribeProtocol={...productCreateProtocol,operation:'merchant.product.describe',typ:'zayvi-catalogue-describe+jwt'} as const;
type DraftAdd = { product: MerchantFirstProduct; requestId: string };
type DraftDescription = { id: string; description: string; category?: string; supplier?: MerchantSupplierSource; videoUrl?: string; brand?: string; salesChannel?: MerchantSalesChannel; variants?: MerchantVariant[] };
const isUuid = (value: unknown): value is string => typeof value === "string" &&
 /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
function checkedDraftAdd(value: unknown): DraftAdd {
 if(!record(value)||!isUuid(value.requestId))throw new OwnerOperationUnavailable();
 return {product:checkedProduct(value.product),requestId:value.requestId};
}
function checkedDraftDescription(value: unknown): DraftDescription {
 if(!record(value)||!isUuid(value.id)||typeof value.description!=='string'||value.description.length>1000||value.description.includes("\0"))throw new OwnerOperationUnavailable();
 const category=value.category===undefined?undefined:parseMerchantCategory(value.category);
 if(category===null)throw new OwnerOperationUnavailable();
 const supplier=value.supplier===undefined?undefined:parseSupplierSource(value.supplier);
 if(supplier===null)throw new OwnerOperationUnavailable();
 const videoUrl=value.videoUrl===undefined||value.videoUrl===''?value.videoUrl:parseProductVideoLink(value.videoUrl);
 const brand=value.brand===undefined?undefined:parseMerchantBrand(value.brand);
 const salesChannel=value.salesChannel===undefined?undefined:parseMerchantSalesChannel(value.salesChannel);
 const variants=value.variants===undefined?undefined:parseMerchantVariants(value.variants);
 if(videoUrl===null||brand===null||salesChannel===null||variants===null)throw new OwnerOperationUnavailable();
 return {id:value.id,description:value.description.trim(),category,...(supplier?{supplier}:{}),...(videoUrl!==undefined?{videoUrl}:{}),...(brand!==undefined?{brand}:{}),...(salesChannel?{salesChannel}:{}),...(variants?{variants}:{})};
}
const contentReadProtocol={...merchantProtocol,operation:'merchant.content.read',typ:'zayvi-merchant-content-read+jwt',resultKey:'content',permission:'store.read'} as const;
const contentSaveProtocol={...contentReadProtocol,operation:'merchant.content.save',typ:'zayvi-merchant-content-save+jwt',inputKey:'content',permission:'store.update'} as const;
type ScopedDeliveryUpdate={market:MerchantDelivery['market'];settings:DeliveryUpdate};
const deliveryReadProtocol={optionalInput:true,inputKey:'delivery',operation:'merchant.delivery.read',issuer:merchantProtocol.issuer,audience:merchantProtocol.audience,typ:'zayvi-merchant-delivery-read+jwt',resultKey:'delivery'} as const;
const deliverySaveProtocol={...deliveryReadProtocol,operation:'merchant.delivery.save',typ:'zayvi-merchant-delivery-save+jwt',inputKey:'delivery',optionalInput:false,permission:'store.update'} as const;
const kredalReadProtocol={...merchantProtocol,operation:'merchant.kredal.read',typ:'zayvi-merchant-kredal-read+jwt',resultKey:'kredal',permission:'integrations.manage'} as const;
const kredalSaveProtocol={...kredalReadProtocol,operation:'merchant.kredal.save',typ:'zayvi-merchant-kredal-save+jwt',inputKey:'kredal'} as const;
const checkoutReadProtocol={...merchantProtocol,operation:'merchant.checkout.read',typ:'zayvi-merchant-checkout-read+jwt',resultKey:'checkout',inputKey:'checkout',optionalInput:true,permission:'finance.manage'} as const;
const checkoutStartProtocol={...checkoutReadProtocol,operation:'merchant.checkout.start',typ:'zayvi-merchant-checkout-start+jwt',lockStore:true} as const;
const checkoutRestartProtocol={...checkoutStartProtocol,operation:'merchant.checkout.restart',typ:'zayvi-merchant-checkout-restart+jwt',inputKey:'checkout',optionalInput:false} as const;
const checkoutSaveProtocol={...checkoutStartProtocol,operation:'merchant.checkout.save',typ:'zayvi-merchant-checkout-save+jwt',inputKey:'checkout',optionalInput:false} as const;
const sourcingReadProtocol={...merchantProtocol,operation:'merchant.sourcing.read',typ:'zayvi-sourcing-read+jwt',resultKey:'sourcing',inputKey:'sourcing',optionalInput:true,permission:'catalogue.read'} as const;
const sourcingWriteProtocol={...sourcingReadProtocol,operation:'merchant.sourcing.write',typ:'zayvi-sourcing-write+jwt',optionalInput:false,permission:'catalogue.write'} as const;
type Protocol<T extends StoreOperation>={
 operation:T; issuer:string; audience:string; typ:string;
 resultKey?:'squareStock'|'testReturn'|'squareOrder'|'shipment'|'supplierPurchase'|'orders'|'product'|'delivery'|'kredal'|'checkout'|'content'|'sourcing'; inputKey?:'squareStock'|'orderReference'|'testReturn'|'squareOrder'|'shipment'|'supplierPurchase'|'product'|'delivery'|'kredal'|'checkout'|'content'|'sourcing'; permission?:TenantPermission; lockStore?:boolean; optionalInput?:boolean;
};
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
export function createRemoteMerchantOrders(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:RemoteDependencies<'merchant.orders.list'>){
 const read = createRemoteStoreOperation(registeredMerchantStore(input,secret,'orders-list'),ordersProtocol,dependencies,value=>{
  const orders=parseMerchantOrders(value);
  if(!orders)throw new OwnerOperationUnavailable();
  return orders;
 });
 return (token:string,reference?:string) => read(token,checkedOrderReference(reference));
}
function checkedOrderReference(value:unknown){
 if(value===undefined)return undefined;
 if(!merchantOrderReference(value))throw new OwnerOperationUnavailable();
 return value;
}
export function createPrivateMerchantOrders(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:PrivateDependencies){
 return createPrivateStoreOperation(registeredMerchantStore(input,secret,'orders-list'),ordersProtocol,dependencies,(client,context,value)=>listMerchantOrders(client,context,checkedOrderReference(value)));
}
export function createRemoteMerchantSquareOrder(input: MerchantSummaryConfig, secret: Uint8Array, dependencies: RemoteDependencies<'merchant.orders.square.record'>) {
 const save = createRemoteStoreOperation(registeredMerchantStore(input, secret, 'square-order-record'), squareOrderProtocol, dependencies, value => value === true);
 return (token: string, order: MerchantSquareOrder) => save(token, order);
}

export function createPrivateMerchantSquareOrder(input: MerchantSummaryConfig, secret: Uint8Array, dependencies: PrivateDependencies) {
 return createPrivateStoreOperation(registeredMerchantStore(input, secret, 'square-order-record'), squareOrderProtocol, dependencies,
  (client, context, value) => recordMerchantSquareOrder(client, context, parseMerchantSquareOrder(value)));
}

export function createRemoteSquareStock(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:RemoteDependencies<'merchant.orders.square-stock'>){
 const update=createRemoteStoreOperation(registeredMerchantStore(input,secret,'square-stock'),squareStockProtocol,dependencies,value=>{
  const result=parseSquareStockResult(value);
  if(!result)throw new OwnerOperationUnavailable();
  return result;
 });
 return (token:string,command:SquareStockCommand)=>update(token,command);
}

export function createPrivateSquareStock(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:PrivateDependencies){
 return createPrivateStoreOperation(registeredMerchantStore(input,secret,'square-stock'),squareStockProtocol,dependencies,(client,context,value)=>{
  const command=parseSquareStockCommand(value);
  if(!command)throw new OwnerOperationUnavailable();
  return updateSquareStock(client,context,command);
 });
}

export function createRemoteMerchantTestReturn(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:RemoteDependencies<'merchant.orders.test-return'>){
 const update=createRemoteStoreOperation(registeredMerchantStore(input,secret,'test-return'),testReturnProtocol,dependencies,value=>{
  const target = value===true ? true as const : parseTestRefundTarget(value);
  if(!target)throw new OwnerOperationUnavailable();
  return target;
 });
 return (token:string,command:TestReturnCommand)=>update(token,command);
}

export function createPrivateMerchantTestReturn(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:PrivateDependencies){
 return createPrivateStoreOperation(registeredMerchantStore(input,secret,'test-return'),testReturnProtocol,dependencies,(client,context,value)=>{
  const command=parseTestReturnCommand(value);
  if(!command)throw new OwnerOperationUnavailable();
  return updateMerchantTestReturn(client,context,command);
 });
}

function checkedShipmentUpdate(input:unknown){
 const update=parseShipmentUpdate(input);
 if(!update)throw new OwnerOperationUnavailable();
 return update;
}

export function createRemoteMerchantShipment(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:RemoteDependencies<'merchant.orders.shipment'>){
 const update=createRemoteStoreOperation(registeredMerchantStore(input,secret,'orders-shipment'),shipmentProtocol,dependencies,value=>{
  if(value!==true)throw new OwnerOperationUnavailable();
  return value;
 });
 return (token:string,shipment:MerchantShipmentUpdate)=>update(token,checkedShipmentUpdate(shipment));
}

export function createPrivateMerchantShipment(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:PrivateDependencies){
 return createPrivateStoreOperation(registeredMerchantStore(input,secret,'orders-shipment'),shipmentProtocol,dependencies,
  (client,context,value)=>updateMerchantShipment(client,context,checkedShipmentUpdate(value)));
}

function checkedSupplierPurchase(value:unknown){
 const purchase=parseSupplierPurchase(value);
 if(!purchase)throw new OwnerOperationUnavailable();
 return purchase;
}

export function createRemoteMerchantSupplierPurchase(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:RemoteDependencies<'merchant.orders.supplier.record'>){
 const recordPurchase=createRemoteStoreOperation(registeredMerchantStore(input,secret,'supplier-purchase'),supplierPurchaseProtocol,dependencies,value=>{
  if(value!==true)throw new OwnerOperationUnavailable();
  return value;
 });
 return (token:string,purchase:MerchantSupplierPurchase)=>recordPurchase(token,checkedSupplierPurchase(purchase));
}

export function createPrivateMerchantSupplierPurchase(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:PrivateDependencies){
 return createPrivateStoreOperation(registeredMerchantStore(input,secret,'supplier-purchase'),supplierPurchaseProtocol,dependencies,
  (client,context,value)=>recordMerchantSupplierPurchase(client,context,checkedSupplierPurchase(value)));
}

export function createRemoteOwnerStoreSummary(input:OwnerLifecycleConfig,secret:Uint8Array,dependencies:RemoteDependencies<'owner.store.summary'>){
 return createRemoteStoreOperation(fixedStore(input,secret),ownerProtocol,dependencies,summary);
}
export function createRemoteMerchantStoreSummary(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:RemoteDependencies<'merchant.store.summary'>){
 return createRemoteStoreOperation(registeredMerchantStore(input,secret),merchantProtocol,dependencies,summary);
}

export function createRemoteMerchantFirstProduct(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:RemoteDependencies<ProductOperation>){
 const read = createRemoteStoreOperation(registeredMerchantStore(input,secret,'first-product-read'),productReadProtocol,dependencies,value=>value===null?null:checkedProduct(value));
 const create = createRemoteStoreOperation(registeredMerchantStore(input,secret,'first-product-create'),productCreateProtocol,dependencies,checkedProduct);
 const list = createRemoteStoreOperation(registeredMerchantStore(input,secret,'product-list'),productListProtocol,dependencies,value=>{
  if(!Array.isArray(value)||value.length>100)throw new OwnerOperationUnavailable();
  return value.map(row=>{
   if(!record(row)||!isUuid(row.id))throw new OwnerOperationUnavailable();
   const product = checkedProduct(row);
   const previewStock: Record<string, PreviewVariantAvailability> = {};
   const previewStockTotals: Record<string, PreviewVariantStockTotals> = {};
   for (const { sku, stock } of product.variants ?? []) {
    const status = record(row.previewStock) ? row.previewStock[sku] : undefined;
    if (status === "held" || status === "sold-out") previewStock[sku] = status;
    const totals = record(row.previewStockTotals) ? parsePreviewVariantStockTotals(row.previewStockTotals[sku], stock) : null;
    if (totals) previewStockTotals[sku] = totals;
   }
   return {id:row.id,isFirst:row.isFirst===true,...product,...(Object.keys(previewStock).length ? {previewStock} : {}),
    ...(Object.keys(previewStockTotals).length ? {previewStockTotals} : {})};
  });
 });
 const add = createRemoteStoreOperation(registeredMerchantStore(input,secret,'product-add'),productAddProtocol,dependencies,value=>value===true);
 const stockHistory = createRemoteStoreOperation(registeredMerchantStore(input,secret,'product-stock-history'),productStockHistoryProtocol,dependencies,value=>{
  const history = parsePreviewStockReleaseHistory(value);
  if (!history) throw new OwnerOperationUnavailable();
  return history;
 });
 const stockSchedule = createRemoteStoreOperation(registeredMerchantStore(input,secret,'product-stock-schedule'),productStockScheduleProtocol,dependencies,value=>{
  const status = parsePreviewStockScheduleStatus(value);
  if (!status) throw new OwnerOperationUnavailable();
  return status;
 });
 const readHammy = createRemoteStoreOperation(registeredMerchantStore(input,secret,'hammy-catalogue-read'),hammyCatalogueProtocol,dependencies,parseHammyMerchantCatalogue);
 const saveHammy = createRemoteStoreOperation(registeredMerchantStore(input,secret,'hammy-catalogue-save'),hammyCatalogueSaveProtocol,dependencies,value=>{
  if(value!=="saved" && value!=="conflict" && value!=="unavailable") throw new OwnerOperationUnavailable();
  return value;
 });
 const describe = createRemoteStoreOperation(registeredMerchantStore(input,secret,'product-describe'),productDescribeProtocol,dependencies,value=>value===true);
 const marketplaceRead = createRemoteStoreOperation(registeredMerchantStore(input,secret,'marketplace-read'),sellerMarketplaceRead,dependencies,value=>{
  if(!Array.isArray(value)||value.length>100)throw new OwnerOperationUnavailable();
  return value as MarketplaceReview[];
 });
 const marketplaceWrite = createRemoteStoreOperation(registeredMerchantStore(input,secret,'marketplace-write'),sellerMarketplaceWrite,dependencies,value=>value===true);
 return {read,list,readHammy,saveHammy:(token:string,edit:HammyListingEdit)=>saveHammy(token,edit),marketplaceRead,marketplaceWrite:(token:string,command:SellerMarketplaceCommand)=>marketplaceWrite(token,command),
  stockHistory:(token:string,productId:string)=>stockHistory(token,productId), stockSchedule,
  create:(token:string,product:MerchantFirstProduct)=>create(token,checkedProduct(product)),
  add:(token:string,value:DraftAdd)=>add(token,checkedDraftAdd(value)),
  describe:(token:string,value:DraftDescription)=>describe(token,checkedDraftDescription(value))};
}

function checkedPreviewContent(value:unknown):MerchantPreviewContent {
 if(!record(value)||!exact(value,['draft','published','revision'])||
    (value.revision!==null&&!isUuid(value.revision)))throw new OwnerOperationUnavailable();
 const draft=value.draft===null?null:parseMerchantPreviewCopy(value.draft);
 const published=value.published===null?null:parseMerchantPreviewCopy(value.published);
 if((value.draft!==null&&!draft)||(value.published!==null&&!published))throw new OwnerOperationUnavailable();
 return {draft,published,revision:value.revision};
}
function checkedContentUpdate(value:unknown):PreviewContentUpdate {
 if(!record(value)||!exact(value,['copy','revision','publish'])||
    (value.revision!==null&&!isUuid(value.revision))||typeof value.publish!=='boolean')throw new OwnerOperationUnavailable();
 const copy=parseMerchantPreviewCopy(value.copy);
 if(!copy)throw new OwnerOperationUnavailable();
 return {copy,revision:value.revision,publish:value.publish};
}
export function createRemoteMerchantContent(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:RemoteDependencies<ContentOperation>){
 const read=createRemoteStoreOperation(registeredMerchantStore(input,secret,'content-read'),contentReadProtocol,dependencies,checkedPreviewContent);
 const save=createRemoteStoreOperation(registeredMerchantStore(input,secret,'content-save'),contentSaveProtocol,dependencies,
  value=>record(value)&&exact(value,['conflict'])&&value.conflict===true?{conflict:true} as const:checkedPreviewContent(value));
 return {read,save:(token:string,content:PreviewContentUpdate)=>save(token,checkedContentUpdate(content))};
}

export function createRemoteMerchantDelivery(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:RemoteDependencies<DeliveryOperation>){
 const read=createRemoteStoreOperation(registeredMerchantStore(input,secret,'delivery-read'),deliveryReadProtocol,dependencies,
  value=>value===null?null:checkedDelivery(value));
 const save=createRemoteStoreOperation(registeredMerchantStore(input,secret,'delivery-save'),deliverySaveProtocol,dependencies,
  value=>record(value)&&exact(value,['conflict'])&&value.conflict===true?{conflict:true} as const:checkedDelivery(value));
 return {
  read:async(token:string,market?:MerchantDelivery['market'])=>{
   const result=await read(token,market===undefined?undefined:checkedDeliveryMarket(market));
   if(market!==undefined&&result?.market!==market)throw new OwnerOperationUnavailable();
   return result;
  },
  save:async(token:string,delivery:DeliveryUpdate,market?:MerchantDelivery['market'])=>{
   const settings=checkedDeliveryUpdate(delivery);
   const result=await save(token,market===undefined?settings:{market:checkedDeliveryMarket(market),settings});
   if(market!==undefined&&!('conflict' in result)&&result.market!==market)throw new OwnerOperationUnavailable();
   return result;
  },
 };
}

function checkedKredalConnection(value:unknown){
 const connection=parseMerchantKredalConnection(value);
 if(!connection)throw new OwnerOperationUnavailable();
 return connection;
}

function checkedKredalSetup(value:unknown):MerchantKredalSetup{
 if(!record(value)||!exact(value,['ready','connection'])||typeof value.ready!=='boolean'||
  (!value.ready&&value.connection!==null))throw new OwnerOperationUnavailable();
 return {ready:value.ready,connection:value.connection===null?null:checkedKredalConnection(value.connection)};
}

export function createRemoteMerchantKredal(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:RemoteDependencies<KredalOperation>){
 const read=createRemoteStoreOperation(registeredMerchantStore(input,secret,'kredal-read'),kredalReadProtocol,dependencies,checkedKredalSetup);
 const save=createRemoteStoreOperation(registeredMerchantStore(input,secret,'kredal-save'),kredalSaveProtocol,dependencies,checkedKredalSetup);
 return {read,save:(token:string,connection:MerchantKredalConnection)=>save(token,checkedKredalConnection(connection))};
}

function checkedCheckout(value:unknown){
 const checkout=parseTestCheckout(value);
 if(!checkout)throw new OwnerOperationUnavailable();
 return checkout;
}

function checkedCheckoutPayment(value:unknown){
 const payment=parseTestCheckoutPayment(value);
 if(!payment)throw new OwnerOperationUnavailable();
 return payment;
}

function checkedCheckoutProduct(value:unknown){
 if(value===undefined)return undefined;
 const productId=parseMerchantCheckoutProduct(value);
 if(!productId)throw new OwnerOperationUnavailable();
 return productId;
}

type CheckoutProductInput = { productId: string; variantSku?: string; marketplace?: true };
function checkedCheckoutSelection(value: unknown): [productId?: string, variantSku?: string, marketplace?: boolean] {
 if(!record(value))return [checkedCheckoutProduct(value)];
 const productId=checkedCheckoutProduct(value.productId);
 const sku=value.variantSku===undefined?undefined:parseMerchantVariantSku(value.variantSku);
 if(!productId||sku===null||(value.marketplace!==undefined&&value.marketplace!==true)||
   !Object.keys(value).every(key=>["productId","variantSku","marketplace"].includes(key)))throw new OwnerOperationUnavailable();
 return [productId,sku,value.marketplace===true];
}

function checkoutProductInput(productId?:string,variantSku?:string,marketplace=false) {
 if(variantSku===undefined&&!marketplace)return checkedCheckoutProduct(productId);
 const [id,sku,channel]=checkedCheckoutSelection({productId,variantSku,marketplace:marketplace?true:undefined});
 return {productId:id!,...(sku?{variantSku:sku}:{}),...(channel?{marketplace:true as const}:{})};
}

function checkedCheckoutReference(value:unknown){
 if(!isMerchantCheckoutReference(value))throw new OwnerOperationUnavailable();
 return value;
}

export function createRemoteMerchantTestCheckout(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:RemoteDependencies<CheckoutOperation>){
 const read=createRemoteStoreOperation(registeredMerchantStore(input,secret,'checkout-read'),checkoutReadProtocol,dependencies,checkedCheckout);
 const start=createRemoteStoreOperation(registeredMerchantStore(input,secret,'checkout-start'),checkoutStartProtocol,dependencies,checkedCheckout);
 const save=createRemoteStoreOperation(registeredMerchantStore(input,secret,'checkout-save'),checkoutSaveProtocol,dependencies,checkedCheckout);
 const restart=createRemoteStoreOperation(registeredMerchantStore(input,secret,'checkout-restart'),checkoutRestartProtocol,dependencies,checkedCheckout);
 return {
  read:(token:string,productId?:string,variantSku?:string,marketplace=false)=>read(token,checkoutProductInput(productId,variantSku,marketplace)),
  start:(token:string,productId?:string,variantSku?:string,marketplace=false)=>start(token,checkoutProductInput(productId,variantSku,marketplace)),
  restart:(token:string,reference:string,productId?:string,variantSku?:string,marketplace=false)=> {
   const selection=checkoutProductInput(productId,variantSku,marketplace);
   const checked=checkedCheckoutReference(reference);
   return restart(token,selection===undefined?checked:typeof selection==='string'
    ?{reference:checked,productId:selection}:{reference:checked,...selection});
  },
  save:(token:string,payment:TestCheckoutPayment)=>save(token,checkedCheckoutPayment(payment))};
}

function checkedDelivery(value:unknown){
 const delivery=parseMerchantDelivery(value);
 if(!delivery)throw new OwnerOperationUnavailable();
 return delivery;
}

function checkedDeliveryMarket(value:unknown){
 const market=parseDeliveryMarket(value);
 if(!market)throw new OwnerOperationUnavailable();
 return market;
}

function checkedDeliveryUpdate(value:unknown){
 const delivery=parseDeliveryUpdate(value);
 if(!delivery)throw new OwnerOperationUnavailable();
 return delivery;
}

function checkedProduct(value:unknown){
 const product=parseMerchantFirstProduct(value);
 if(!product)throw new OwnerOperationUnavailable();
 return product;
}

function createRemoteStoreOperation<T extends StoreOperation, R>(
 mode:SummaryMode,protocol:Protocol<T>,dependencies:RemoteDependencies<T>,parse:(value:unknown,config:OwnerLifecycleConfig)=>R,
){
 const {operation,issuer,audience,typ,resultKey='store',inputKey,optionalInput}=protocol, {key}=mode;
 return async(token:string|undefined,input?:number|SquareStockCommand|TestReturnCommand|MerchantSquareOrder|SellerSourceCommand|SellerMarketplaceCommand|MerchantShipmentUpdate|MerchantSupplierPurchase|MerchantFirstProduct|DeliveryUpdate|ScopedDeliveryUpdate|MerchantKredalConnection|TestCheckoutPayment|DraftAdd|DraftDescription|HammyListingEdit|PreviewContentUpdate|(CheckoutProductInput & {reference?:string})|string):Promise<R>=>{try{
  if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token))throw new OwnerOperationUnavailable();
  const session=validateStoredOwnerSession(await dependencies.loadSession(token));
  if(session.issuer!==mode.issuer||!mode.acceptsRole(session.role))throw new OwnerOperationUnavailable();
  const config=mode.bind(session.tenantId,session.storeId);
  const assurance=await dependencies.verifyCurrentAssurance({...session}, token);
  if(assurance.active!==true||assurance.mfaVerified!==true)throw new OwnerOperationUnavailable();
  const now=Math.floor(Date.now()/1000),sessionHash=createHash('sha256').update(token).digest('hex');
  const proof=await new SignJWT({operation,session_hash:sessionHash,tenant:config.tenantId,store:config.storeId,provider_issuer:session.issuer,
   auth_time:session.authenticationTime,provider_session:session.providerSessionId,provider_token:session.providerTokenId,session_exp:session.expiresAt,mfa:true, ...(inputKey && (!optionalInput || input!==undefined) ? {[inputKey]:input} : {})})
   .setProtectedHeader({alg:'HS256',typ}).setIssuer(issuer).setAudience(audience).setSubject(session.subject).setIssuedAt(now).setExpirationTime(Math.min(now+15,session.expiresAt)).sign(key);
  const reply=await dependencies.invoke({version:1,operation,proof});
  if(!record(reply)||!exact(reply,['version','ok',resultKey])||reply.version!==1||reply.ok!==true)throw new OwnerOperationUnavailable();
  return parse(reply[resultKey],config);
 }catch{throw new OwnerOperationUnavailable();}};
}
export function createRemoteMerchantSourcing(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:RemoteDependencies<SourcingOperation>){
 const read=createRemoteStoreOperation(registeredMerchantStore(input,secret,'sourcing-read'),sourcingReadProtocol,dependencies,value=>{
  if(!Array.isArray(value))throw new OwnerOperationUnavailable();
  return value as SourceRequest[];
 });
 const write=createRemoteStoreOperation(registeredMerchantStore(input,secret,'sourcing-write'),sourcingWriteProtocol,dependencies,value=>value===true);
 return {read:(token:string,page?:number)=>read(token,sourcingPage(page)),write:(token:string,command:SellerSourceCommand)=>write(token,command)};
}
export function createPrivateMerchantSourcing(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:PrivateDependencies){
 const read=createPrivateStoreOperation(registeredMerchantStore(input,secret,'sourcing-read'),sourcingReadProtocol,dependencies,readSellerSourcing);
 const write=createPrivateStoreOperation(registeredMerchantStore(input,secret,'sourcing-write'),sourcingWriteProtocol,dependencies,(client,context,value)=>{
  const command=parseSellerSourceCommand(value);
  if(!command)throw new OwnerOperationUnavailable();
  return writeSellerSourcing(client,context,command);
 });
 return {read,write};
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
 const list = createPrivateStoreOperation(registeredMerchantStore(input,secret,'product-list'),productListProtocol,dependencies,listMerchantDraftProductsWithPreviewStock);
 const stockHistory = createPrivateStoreOperation(registeredMerchantStore(input,secret,'product-stock-history'),productStockHistoryProtocol,dependencies,(client,context,value)=>{
  const productId = parseMerchantCheckoutProduct(value);
  if (!productId) throw new OwnerOperationUnavailable();
  return readPreviewStockReleaseHistory(client,context,productId);
 });
 const stockSchedule = createPrivateStoreOperation(registeredMerchantStore(input,secret,'product-stock-schedule'),productStockScheduleProtocol,dependencies,
  (client,context)=>readPreviewStockScheduleStatus(client,{tenantId:context.tenantId,storeId:context.store.id}));
 const readHammy = createPrivateStoreOperation(registeredMerchantStore(input,secret,'hammy-catalogue-read'),hammyCatalogueProtocol,dependencies,readHammyMerchantCatalogue);
 const saveHammy = createPrivateStoreOperation(registeredMerchantStore(input,secret,'hammy-catalogue-save'),hammyCatalogueSaveProtocol,dependencies,(client,context,value)=>{
  const edit=parseHammyListingEdit(value);
  if(!edit)throw new OwnerOperationUnavailable();
  return saveHammyMerchantListing(client,context,edit);
 });
 const add = createPrivateStoreOperation(registeredMerchantStore(input,secret,'product-add'),productAddProtocol,dependencies,(client,context,value)=>{
  const {product,requestId}=checkedDraftAdd(value);
  return addMerchantDraftProduct(client,context,product,requestId);
 });
 const describe = createPrivateStoreOperation(registeredMerchantStore(input,secret,'product-describe'),productDescribeProtocol,dependencies,(client,context,value)=>{
  const {id,description,category,supplier,videoUrl,brand,salesChannel,variants}=checkedDraftDescription(value);
  return editMerchantDraftDescription(client,context,id,description,category,supplier,videoUrl,brand,salesChannel,variants);
 });
 const marketplaceRead = createPrivateStoreOperation(registeredMerchantStore(input,secret,'marketplace-read'),sellerMarketplaceRead,dependencies,readSellerMarketplaceReviews);
 const marketplaceWrite = createPrivateStoreOperation(registeredMerchantStore(input,secret,'marketplace-write'),sellerMarketplaceWrite,dependencies,(client,context,value)=>{
  const command=sellerMarketplaceCommand(value);
  if(!command)throw new OwnerOperationUnavailable();
  return writeSellerMarketplaceReview(client,context,command);
 });
 return {read,create,list,stockHistory,stockSchedule,readHammy,saveHammy,add,describe,marketplaceRead,marketplaceWrite};
}

export function createPrivateMerchantContent(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:PrivateDependencies){
 const read=createPrivateStoreOperation(registeredMerchantStore(input,secret,'content-read'),contentReadProtocol,dependencies,readMerchantPreviewContent);
 const save=createPrivateStoreOperation(registeredMerchantStore(input,secret,'content-save'),contentSaveProtocol,dependencies,
  (client,context,value)=>saveMerchantPreviewContent(client,context,checkedContentUpdate(value)));
 return {read,save};
}

export function createPrivateMerchantDelivery(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:PrivateDependencies){
 const read=createPrivateStoreOperation(registeredMerchantStore(input,secret,'delivery-read'),deliveryReadProtocol,dependencies,
  (client,context,value)=>readMerchantDelivery(client,context,value===undefined?undefined:checkedDeliveryMarket(value)));
 const save=createPrivateStoreOperation(registeredMerchantStore(input,secret,'delivery-save'),deliverySaveProtocol,dependencies,
    (client,context,delivery)=>{
   if(record(delivery)&&exact(delivery,['market','settings'])){
    return saveMerchantDelivery(client,context,checkedDeliveryUpdate(delivery.settings),checkedDeliveryMarket(delivery.market));
   }
   return saveMerchantDelivery(client,context,checkedDeliveryUpdate(delivery));
  });
 return {read,save};
}

export function createPrivateMerchantKredal(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:PrivateDependencies){
 const read=createPrivateStoreOperation(registeredMerchantStore(input,secret,'kredal-read'),kredalReadProtocol,dependencies,readMerchantKredalSetup);
 const save=createPrivateStoreOperation(registeredMerchantStore(input,secret,'kredal-save'),kredalSaveProtocol,dependencies,
  (client,context,connection)=>saveMerchantKredalConnection(client,context,checkedKredalConnection(connection)));
 return {read,save};
}

export function createPrivateMerchantTestCheckout(input:MerchantSummaryConfig,secret:Uint8Array,dependencies:PrivateDependencies){
 const read=createPrivateStoreOperation(registeredMerchantStore(input,secret,'checkout-read'),checkoutReadProtocol,dependencies,
  (client,context,selection)=>readTestCheckout(client,context,...checkedCheckoutSelection(selection)));
 const start=createPrivateStoreOperation(registeredMerchantStore(input,secret,'checkout-start'),checkoutStartProtocol,dependencies,
  (client,context,selection)=>startTestCheckout(client,context,undefined,...checkedCheckoutSelection(selection)));
 const save=createPrivateStoreOperation(registeredMerchantStore(input,secret,'checkout-save'),checkoutSaveProtocol,dependencies,
  (client,context,payment)=>saveTestCheckoutPayment(client,context,checkedCheckoutPayment(payment)));
 const restart=createPrivateStoreOperation(registeredMerchantStore(input,secret,'checkout-restart'),checkoutRestartProtocol,dependencies,
  (client,context,value)=>{
   if(record(value)){
    const {reference,...selection}=value;
    return startTestCheckout(client,context,checkedCheckoutReference(reference),...checkedCheckoutSelection(selection));
   }
   return startTestCheckout(client,context,checkedCheckoutReference(value));
  });
 return {read,start,restart,save};
}

async function readStoreSummary(client:StoreDatabaseClient,context:StoreRequestContext){
 const {rows}=await client.query('SELECT id,name,slug,status FROM public.stores WHERE tenant_id=$1::uuid AND id=$2::uuid',[context.tenantId,context.store.id]);
 if(rows.length!==1)throw new OwnerOperationUnavailable();
 return summary(rows[0],{storeId:context.store.id});
}

function createPrivateStoreOperation<R>(
 mode:SummaryMode,protocol:Protocol<StoreOperation>,dependencies:PrivateDependencies,
 execute:(client:StoreDatabaseClient,context:StoreRequestContext,input:unknown)=>Promise<R>,
){
 const {operation,issuer,audience,typ,resultKey='store',inputKey,permission='store.read',lockStore,optionalInput}=protocol, {key}=mode;
 return async(request:unknown)=>{try{
  if(!record(request)||!exact(request,['version','operation','proof'])||request.version!==1||request.operation!==operation||!text(request.proof,8192))throw new OwnerOperationUnavailable();
  const {payload}=await jwtVerify(request.proof,key,{issuer,audience,typ,algorithms:['HS256'],maxTokenAge:15,
   requiredClaims:['iat','exp','sub','operation','session_hash','tenant','store','provider_issuer','auth_time','provider_session','provider_token','session_exp','mfa']});
  const issuedAt=Number(payload.iat),expiresAt=Number(payload.exp);
  if(!exact(payload,['iss','aud','sub','iat','exp','operation','session_hash','tenant','store','provider_issuer','auth_time','provider_session','provider_token','session_exp','mfa',...(inputKey&&(!optionalInput||Object.hasOwn(payload,inputKey))?[inputKey]:[])])||
   payload.aud!==audience||payload.operation!==operation||payload.provider_issuer!==mode.issuer||payload.mfa!==true||
   typeof payload.session_hash!=='string'||!/^[a-f0-9]{64}$/.test(payload.session_hash)||!Number.isSafeInteger(payload.iat)||!Number.isSafeInteger(payload.exp)||
   issuedAt>Math.floor(Date.now()/1000)||expiresAt>issuedAt+15)throw new OwnerOperationUnavailable();
  const config=mode.bind(payload.tenant,payload.store);
  const access=createOwnerSessionAccess(config,{
   ...dependencies,
   stores: lockStore||(inputKey==='delivery'&&!optionalInput)||inputKey==='kredal'?dependencies.storesForUpdate:dependencies.stores,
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
  const result=await access(payload.session_hash,permission,context=>dependencies.withTenantClient(context.tenantId,async client=>{
   if(expiresAt<=Math.floor(Date.now()/1000))throw new OwnerOperationUnavailable();
   return execute(client,context,inputKey?payload[inputKey]:undefined);
  }));
  return {version:1,ok:true,[resultKey]:result};
 }catch{throw new OwnerOperationUnavailable();}};
}
