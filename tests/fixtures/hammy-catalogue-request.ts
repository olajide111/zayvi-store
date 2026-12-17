type TestMerchant = "ola" | "hammy" | "expired" | "guest";

let merchant: TestMerchant = "guest";
export let catalogueReads = 0;

export function setTestMerchant(value: TestMerchant) {
  merchant = value;
  catalogueReads = 0;
}

export async function getMerchantPreviewSession() {
  if (merchant === "guest") return null;

  return {
    token: "merchant-test-session",
    runtime: {
      readStore: async () => merchant === "expired" ? null : { slug: merchant },
      firstProduct: {
        readHammy: async () => {
          catalogueReads += 1;
          return {
            total: 1,
            listings: [{
              id: "b60d81dc-eb95-4a4d-b8fd-3c7ea44b542f",
              name: "Sample UK listing",
              sku: null,
              status: "active",
              ukPrice: "24.00",
              publication: null,
              activeVariants: 1,
            }],
          };
        },
      },
    },
  };
}
