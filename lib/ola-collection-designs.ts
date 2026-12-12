export const olaCollectionDesigns = [
  ["aso-oke", "Aso-Òkè", "Woven cloth and structured accessories", [
    ["Indigo Stripe Gèlè", "A structured head tie in deep indigo and cream."],
    ["Copper Stripe Clutch", "A compact woven occasion bag with a lined interior."],
    ["Heritage Panel Pouch", "A zip pouch designed to use narrow woven panels."],
    ["Woven Occasion Stole", "A long woven layer for weddings and celebrations."],
  ]],
  ["ankara", "Ankara", "Wax-print clothing and accessories", [
    ["Marigold Wrap Skirt", "An adjustable cotton skirt in a warm geometric print."],
    ["Indigo Print Kimono", "An open-front layer with room for everyday styling."],
    ["Market-Day Tote", "A lined fabric tote with contrasting outer and inner prints."],
    ["Pocket Print Shirt", "A plain cotton shirt with a printed breast pocket and cuff facing."],
  ]],
  ["adire", "Adire", "Indigo and resist-dyed textile concepts", [
    ["Indigo Cloud Wrap", "A soft cotton wrap with an irregular resist-dyed pattern."],
    ["River Lines Shirt", "An easy short-sleeve shirt in striped indigo."],
    ["Dusk and Salt Scarf", "A lightweight scarf in indigo and soft cream."],
    ["Rainmark Robe", "An open-front robe with a roomy cut and tie waist."],
  ]],
  ["mens-wear", "Men’s Native Wear", "Everyday tailoring and occasion wear", [
    ["Deep Indigo Senator Set", "A clean tunic and straight-leg trousers with measured sizing."],
    ["Sand Embroidered Kaftan", "A neutral kaftan with subtle embroidery at the neckline."],
    ["Celebration Agbada", "A flowing occasion layer designed for made-to-order fitting."],
    ["Palm Print Camp Shirt", "Relaxed short sleeves and an easy collar for everyday wear."],
  ]],
  ["womens-wear", "Women’s Native Wear", "Wraps, dresses and coordinated sets", [
    ["Midnight Boubou", "A roomy occasion dress in a deep indigo colourway."],
    ["Copper Iro & Buba", "A coordinated wrapper and blouse in warm copper tones."],
    ["Garden Wrap Dress", "An adjustable-waist dress with a woven cotton print."],
    ["Cobalt Co-ord", "A relaxed top and wide-leg trouser set that can be worn separately."],
  ]],
  ["headwraps", "Headwraps & Scarves", "Easy-to-style wraps and layers", [
    ["Indigo Everyday Headwrap", "A long cotton wrap sized for multiple tying styles."],
    ["Knot & Go Headwrap", "A pre-tied design with an adjustable fit."],
    ["Rust Narrow Scarf", "A soft narrow scarf designed for hair, neck or bag styling."],
    ["Celebration Gèlè", "A structured head tie designed to hold a sculptural fold."],
  ]],
  ["beads", "Jewellery & Beads", "Beaded jewellery and gift ideas", [
    ["Amber Glass Bracelet Set", "Stackable rounded beads in amber and clear tones."],
    ["Indigo Bead Necklace", "A short strand designed for an adjustable fit."],
    ["Gold & Clay Drop Earrings", "A lightweight design with material and clasp details to confirm."],
    ["Market Colour Bead Strand", "A mixed-colour necklace inspired by everyday market palettes."],
  ]],
  ["bags", "Bags & Pouches", "Textile bags for work, evenings and travel", [
    ["Woven Evening Clutch", "A compact Aso-Òkè panel bag with a detachable strap concept."],
    ["Ankara Everyday Tote", "A roomy cotton tote with a reinforced base."],
    ["Indigo Zip Pouch", "A pocket-sized textile pouch for essentials."],
    ["Print Travel Organiser", "A lined zip organiser sized for small accessories."],
  ]],
  ["palm-raffia", "Palm & Raffia", "Handwoven bags and household pieces", [
    ["Rounded Mini Basket Bag", "A compact handwoven bag with rounded handles."],
    ["Market Carry Basket", "An open basket with a broad base and sturdy handles."],
    ["Woven Placemat Pair", "Two flat woven mats designed for simple table styling."],
    ["Palm Storage Basket", "A small lidded basket for keeping household items together."],
  ]],
  ["sewing", "Sewing Fabrics & Kits", "Dressmaking fabric and projects at home", [
    ["Ankara Cotton by the Metre", "Dressmaking cotton with width and fabric weight on the label."],
    ["Wax Print Fat-Quarter Set", "Four coordinated cotton cuts for quilting and small projects."],
    ["Make Your Own Wrap Skirt", "A beginner project with fabric, tie material and a size guide."],
    ["Make Your Own Tote", "A sewing kit with outer fabric, lining and clear illustrated instructions."],
  ]],
  ["art-home", "Art & Home", "Art and textiles for the home", [
    ["Indigo Textile Wall Panel", "A mounted textile concept with maker credit and material details."],
    ["Market Morning Art Print", "A West African market-scene print concept for a future artist collaboration."],
    ["Woven Cushion Cover", "A removable cover with a woven panel and plain reverse."],
    ["Printed Table Runner", "A long wax-print textile intended for a dining or side table."],
  ]],
] as const;

export const olaDesignArtworkTab = "Collection artwork";
export const olaProductPhotosTab = "Product photos";

export function isOlaCollectionStore(store: { slug: string; name: string }) {
  return store.slug === "ola" || store.name.trim().toLowerCase() === "ola";
}

export function isOlaDesignArtworkTab(title: string) {
  return title.trim().toLowerCase() === olaDesignArtworkTab.toLowerCase();
}

export function isOlaProductPhotosTab(title: string) {
  return title.trim().toLowerCase() === olaProductPhotosTab.toLowerCase();
}

export function olaArtworkOverrides(body?: string) {
  if (!body) return null;
  const [directory, selection = "all"] = body.split(/\r?\n/).map(line => line.trim());
  let url: URL;
  try { url = new URL(directory); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash) return null;
  url.pathname = url.pathname.replace(/\/*$/, "/");
  const ids = selection === "all" ? null : new Set(selection.split(",").map(id => id.trim()));
  return { base: url.href, ids };
}

export function olaProductPhoto(photos: ReturnType<typeof olaArtworkOverrides>, id: string) {
  return photos?.ids?.has(id) && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) ? `${photos.base}${id}.webp` : "";
}
