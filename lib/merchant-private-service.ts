import { createPrivateMarketplaceReview, type MarketplaceReviewRequest } from "./marketplace-review-rpc";
import { createPrivateStaffSourcing } from "./admin-sourcing-rpc";
import { createPrivateMerchantSourcing } from "./owner-store-summary-rpc";
import { createPrivateMerchantCheckoutConfirmation } from "./merchant-test-checkout-confirmation";
import { createMerchantSessionTokenDispatcher } from "./merchant-session-token-store";
import { createPrivateMerchantLoginDispatcher, createPrivateMerchantRegistrationDispatcher } from "./merchant-registration-rpc";
import { createVerifiedMerchantLoginWriter, createVerifiedMerchantRegistrationWriter } from "./merchant-registration-completion";
import { createPostgresEncryptedOwnerAttemptStore } from "./owner-login-attempts";
import { createOwnerAttemptDispatcher } from "./owner-attempt-rpc";
import { createPostgresOwnerLimitStore } from "./owner-rate-limit";
import { createOwnerLimitDispatcher } from "./owner-rate-limit-rpc";
import { createMerchantSessionDispatcher } from "./merchant-session-lifecycle-rpc";
import { createPostgresMerchantSessionLifecycle, createPostgresOwnerSessions } from "./owner-sessions";
import { createStoreDatabaseAdapters, type StoreDatabaseClient, type StoreDatabasePool } from "./store-database";
import { createTenantMembershipDirectory } from "./tenant-membership-directory";
import { createPrivatePreviewStockSweep, previewStockSweepOperation, type PreviewStockSweepRequest } from "./merchant-preview-stock-sweep";
import { createPrivateSquareStock, createPrivateMerchantTestReturn, createPrivateMerchantSquareOrder, createPrivateMerchantOrders, createPrivateMerchantShipment, createPrivateMerchantSupplierPurchase, createPrivateMerchantTestCheckout, createPrivateMerchantKredal, createPrivateMerchantDelivery, createPrivateMerchantContent, createPrivateMerchantFirstProduct, createPrivateMerchantStoreSummary } from "./owner-store-summary-rpc";

/** Direct private Lambda payload only. IAM must authenticate the caller before invocation. */
export function createMerchantPrivateService(
  config: { deployment: string; providerIssuer: string },
  proofKey: Uint8Array,
  dependencies: {
    registrationPool: StoreDatabasePool;
    applicationPool: StoreDatabasePool;
    lookup: Pick<StoreDatabaseClient, "query">;
  },
) {
  const { lookup } = dependencies;
  const database = createStoreDatabaseAdapters(dependencies.applicationPool);
  const directory = createTenantMembershipDirectory({ discovery: lookup, withTenantClient: database.withTenantClient });
  const sessions = createPostgresOwnerSessions({ lookup, withTenantClient: database.withTenantClient });
  const sessionDependencies = { ...database, membershipDirectory: directory, writeSession: sessions.writeSession };
  const writer = createVerifiedMerchantRegistrationWriter(dependencies.registrationPool, sessionDependencies);
  const register = createPrivateMerchantRegistrationDispatcher(config, proofKey, writer);
  const signIn = createPrivateMerchantLoginDispatcher(config, proofKey, createVerifiedMerchantLoginWriter(lookup, sessionDependencies));
  const attempt = createOwnerAttemptDispatcher(createPostgresEncryptedOwnerAttemptStore(lookup));
  const limit = createOwnerLimitDispatcher(createPostgresOwnerLimitStore(lookup));
  const tokens = createMerchantSessionTokenDispatcher(config, lookup);
  const lifecycle = createMerchantSessionDispatcher(config, lookup);
  const storeAccess = {
    ...database, membershipDirectory: directory,
    sessions: createPostgresMerchantSessionLifecycle(lookup, config.providerIssuer),
  };
  const recordSupplierPurchase = createPrivateMerchantSupplierPurchase(config, proofKey, storeAccess);
  const updateShipment = createPrivateMerchantShipment(config, proofKey, storeAccess);
  const recordSquareOrder = createPrivateMerchantSquareOrder(config, proofKey, storeAccess);
  const squareStock = createPrivateSquareStock(config, proofKey, storeAccess);
  const updateTestReturn = createPrivateMerchantTestReturn(config, proofKey, storeAccess);
  const readOrders = createPrivateMerchantOrders(config, proofKey, storeAccess);
  const readStore = createPrivateMerchantStoreSummary(config, proofKey, storeAccess);
  const confirmCheckout = createPrivateMerchantCheckoutConfirmation(proofKey, lookup, database);
  const checkout = createPrivateMerchantTestCheckout(config, proofKey, storeAccess);
  const kredal = createPrivateMerchantKredal(config, proofKey, storeAccess);
  const content = createPrivateMerchantContent(config, proofKey, storeAccess);
  const delivery = createPrivateMerchantDelivery(config, proofKey, storeAccess);
  const sourcing = createPrivateMerchantSourcing(config, proofKey, storeAccess);
  const marketplace = createPrivateMarketplaceReview(proofKey, dependencies.registrationPool, database);
  const staffSourcing = createPrivateStaffSourcing(proofKey, dependencies.registrationPool);
  const firstProduct = createPrivateMerchantFirstProduct(config, proofKey, storeAccess);
  const stockSweep = createPrivatePreviewStockSweep(proofKey, config.providerIssuer, lookup, database);

  return async (event: unknown): Promise<unknown> => {
    if (event && typeof event === "object" && "operation" in event) {
      switch (event.operation) {
        case previewStockSweepOperation:
          return stockSweep(event as PreviewStockSweepRequest);
        case "owner.attempt.create":
        case "owner.attempt.consume":
          return attempt(event);
        case "owner.limit.consume":
          return limit(event);
        case "merchant.login.complete":
          return signIn(event);
        case "merchant.registration.complete":
          return register(event);
        case "merchant.orders.supplier.record":
          return recordSupplierPurchase(event);
        case "merchant.orders.shipment":
          return updateShipment(event);
        case "merchant.orders.square.record":
          return recordSquareOrder(event);
        case "merchant.orders.square-stock":
          return squareStock(event);
        case "merchant.orders.test-return":
          return updateTestReturn(event);
        case "merchant.orders.list":
          return readOrders(event);
        case "merchant.store.summary":
          return readStore(event);
        case "merchant.product.first.read":
          return firstProduct.read(event);
        case "merchant.product.first.create":
          return firstProduct.create(event);
        case "merchant.product.list":
          return firstProduct.list(event);
        case "merchant.product.stock-history":
          return firstProduct.stockHistory(event);
        case "merchant.product.stock-schedule":
          return firstProduct.stockSchedule(event);
        case "merchant.product.hammy.read":
          return firstProduct.readHammy(event);
        case "merchant.product.hammy.save":
          return firstProduct.saveHammy(event);
        case "merchant.product.add":
          return firstProduct.add(event);
        case "marketplace.review":
          return marketplace(event as MarketplaceReviewRequest);
        case "merchant.marketplace.read":
          return firstProduct.marketplaceRead(event);
        case "merchant.marketplace.write":
          return firstProduct.marketplaceWrite(event);
        case "merchant.product.describe":
          return firstProduct.describe(event);
        case "merchant.content.read":
          return content.read(event);
        case "merchant.content.save":
          return content.save(event);
        case "merchant.delivery.read":
          return delivery.read(event);
        case "merchant.delivery.save":
          return delivery.save(event);
        case "merchant.checkout.confirm":
          return confirmCheckout(event);
        case "merchant.checkout.read":
          return checkout.read(event);
        case "merchant.checkout.start":
          return checkout.start(event);
        case "merchant.checkout.restart":
          return checkout.restart(event);
        case "merchant.checkout.save":
          return checkout.save(event);
        case "merchant.sourcing.read":
          return sourcing.read(event);
        case "merchant.sourcing.write":
          return sourcing.write(event);
        case "staff.sourcing":
          return staffSourcing(event as Parameters<typeof staffSourcing>[0]);
        case "merchant.kredal.read":
          return kredal.read(event);
        case "merchant.kredal.save":
          return kredal.save(event);
        case "merchant.token.save":
        case "merchant.token.read":
          return tokens(event);
        case "merchant.session.lookup":
        case "merchant.session.revoke":
          return lifecycle(event);
      }
    }
    throw new Error("Invalid private merchant request.");
  };
}
