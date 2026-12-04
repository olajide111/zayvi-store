export async function headers() {
  return new Headers({ "x-vercel-ip-country": "GB" });
}

export async function getMerchantPreviewSession() {
  return {
    token: "merchant-test-session",
    runtime: {
      readStore: async () => ({ name: "Ola" }),
      firstProduct: {
        read: async () => null,
        list: async () => [
          { id: "ng-travel", category: "Travel", name: "Nigeria travel pouch", market: "NG", price: "3500.00" },
          { id: "gb-home", category: "Home", name: "UK ceramic pot", market: "GB", price: "24.00" },
        ],
      },
      content: { read: async () => ({ published: { menu: ["collection"] } }) },
    },
  };
}
