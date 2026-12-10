function reviewSupplierImage(candidate, input) {
  if (!candidate.image_url || input?.imageDecision === "omit" || input?.imageDecision === undefined) {
    return { image: "", imageRights: null };
  }

  if (input.expectedImageUrl !== candidate.image_url) {
    throw Object.assign(new Error("The supplier image changed. Reload the candidate before approving it."), { statusCode: 409 });
  }

  let source;
  try {
    source = new URL(candidate.image_url);
  } catch {
    source = null;
  }
  if (source?.protocol !== "https:" || source.username || source.password) {
    throw Object.assign(new Error("Use an HTTPS supplier image or approve without the image."), { statusCode: 400 });
  }
  const evidence = typeof input.imageEvidence === "string" ? input.imageEvidence.trim() : "";
  if (input.imageDecision !== "licensed" || evidence.length < 10 || evidence.length > 1000 || evidence.includes("\u0000")) {
    throw Object.assign(new Error("Record the supplier's storefront image permission or approve without the image."), { statusCode: 400 });
  }

  return {
    image: candidate.image_url,
    imageRights: {
      supplierId: candidate.supplier_id,
      sourceUrl: candidate.image_url,
      marketCode: candidate.market_code,
      scope: "storefront",
      evidence,
      reviewedAt: new Date().toISOString()
    }
  };
}

function storefrontImage(attributes, marketCode) {
  const image = attributes.image || "";
  if (attributes.discoverySource !== "supplier_feed") return image;
  const rights = attributes.imageRights;
  return rights?.scope === "storefront" && rights.marketCode === marketCode && rights.sourceUrl === image ? image : "";
}

/**
 * An admin changes the photo of a product that came from a supplier feed (Products > Edit).
 * Returns the imageRights to store: an object to record, or null to remove the old record
 * (the photo was cleared). The admin must say where the photo came from, because the
 * storefront shows a supplier-feed photo only when imageRights names that exact link.
 */
function adminImageRights(currentAttributes, nextImage, evidenceInput, marketCode, now = new Date()) {
  const previous = currentAttributes?.imageRights;
  if (!marketCode || (previous?.marketCode && previous.marketCode !== marketCode)) {
    throw Object.assign(new Error("Edit this supplier image in its catalogue market."), { statusCode: 409 });
  }
  if (!nextImage) return null;
  const evidence = typeof evidenceInput === "string" ? evidenceInput.trim() : "";
  if (evidence.length < 10 || evidence.length > 1000 || evidence.includes("\u0000")) {
    throw Object.assign(
      new Error("Say where this photo came from (at least 10 characters) to use it on a supplier product."),
      { statusCode: 400 }
    );
  }
  return {
    supplierId: previous?.supplierId ?? null,
    sourceUrl: nextImage,
    marketCode,
    scope: "storefront",
    evidence,
    reviewedAt: now.toISOString(),
    setBy: "admin"
  };
}

module.exports = { reviewSupplierImage, storefrontImage, adminImageRights };
