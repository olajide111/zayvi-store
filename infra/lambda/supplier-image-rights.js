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

function validNote(value) {
  const note = typeof value === "string" ? value.trim() : "";
  return note.length >= 10 && note.length <= 1000 && !note.includes("\u0000") ? note : "";
}

function galleryRightMatches(entry, url, marketCode) {
  return Boolean(entry) && entry.scope === "storefront" && entry.marketCode === marketCode && entry.sourceUrl === url;
}

/**
 * The extra (non-primary) photos of a supplier-feed product that the storefront may show in this
 * market: only those named, by exact link, in attributes.galleryRights. The primary photo keeps its
 * own record in attributes.imageRights.
 */
function approvedGalleryImages(attributes, marketCode) {
  const rights = Array.isArray(attributes?.galleryRights) ? attributes.galleryRights : [];
  const primary = attributes?.image || "";
  const extras = Array.isArray(attributes?.images) ? attributes.images : [];
  return extras.filter((url, index) =>
    url && url !== primary && extras.indexOf(url) === index && rights.some((entry) => galleryRightMatches(entry, url, marketCode))
  );
}

/**
 * An admin saves the extra photos of a supplier-feed product (Products > Edit). Returns the
 * galleryRights to store, one record per extra photo in gallery order:
 *  - a photo that already has a record for this exact link and market keeps it (a new note replaces it);
 *  - a new photo needs its own source note of 10 to 1000 characters, given in evidenceByUrl[link];
 *  - a photo that was removed or replaced loses its record, because the record is only built from the
 *    photos that remain.
 * extras must not include the primary photo.
 */
function adminGalleryRights(currentAttributes, extras, evidenceByUrl, marketCode, now = new Date()) {
  if (!marketCode) {
    throw Object.assign(new Error("Edit these supplier photos in their catalogue market."), { statusCode: 409 });
  }
  const previous = Array.isArray(currentAttributes?.galleryRights) ? currentAttributes.galleryRights : [];
  const notes = evidenceByUrl && typeof evidenceByUrl === "object" && !Array.isArray(evidenceByUrl) ? evidenceByUrl : {};
  const unique = [...new Set((extras || []).filter(Boolean))];
  const otherMarkets = previous.filter(entry => entry?.scope === "storefront" && entry.marketCode !== marketCode);
  // The underlying gallery is shared by markets. A save must not drop another market's approved photo.
  if (otherMarkets.some(entry => !unique.includes(entry.sourceUrl))) {
    throw Object.assign(new Error("This edit would remove a photo approved in another market."), { statusCode: 409 });
  }

  const currentMarket = unique.map((url, index) => {
    const kept = previous.find((entry) => galleryRightMatches(entry, url, marketCode));
    const note = Object.prototype.hasOwnProperty.call(notes, url) ? validNote(notes[url]) : "";
    if (!note && kept) return kept;
    if (!note) {
      throw Object.assign(
        new Error(`Say where gallery photo ${index + 1} came from (10 to 1,000 characters) to use it on a supplier product.`),
        { statusCode: 400 }
      );
    }
    return {
      sourceUrl: url,
      marketCode,
      scope: "storefront",
      evidence: note,
      reviewedAt: now.toISOString(),
      setBy: "admin"
    };
  });
  return [...currentMarket, ...otherMarkets];
}

module.exports = { reviewSupplierImage, storefrontImage, adminImageRights, approvedGalleryImages, adminGalleryRights };
