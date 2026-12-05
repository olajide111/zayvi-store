import { randomUUID } from "node:crypto";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { NextRequest, NextResponse } from "next/server";
import { hasAdminSession } from "@/lib/admin-auth";
import { getS3Storage } from "@/lib/s3";
import {
  MAX_SUPPLIER_IMAGE_BYTES,
  parseSupplierImageUrl,
  SUPPLIER_IMAGE_TYPES,
} from "@/lib/discovery/supplier-image-source";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * Copies one supplier photo (CJ hosts only) into Zayvi's own image storage, so the catalogue keeps it
 * and it can be replaced or edited later. The original supplier link stays in the discovery record.
 */
export async function POST(request: NextRequest) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Please sign in to copy images." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const source = parseSupplierImageUrl((body as { url?: unknown } | null)?.url);
  if (!source) {
    return NextResponse.json({ error: "Only photos hosted by CJ can be copied." }, { status: 400 });
  }

  const cloudFrontDomain = process.env.CLOUDFRONT_DOMAIN?.replace(/^https?:\/\//, "").replace(/\/$/, "");
  if (!cloudFrontDomain) {
    return NextResponse.json({ error: "Image delivery is not configured. Check CLOUDFRONT_DOMAIN." }, { status: 500 });
  }

  try {
    const response = await fetch(source, { redirect: "error", signal: AbortSignal.timeout(15000) });
    if (!response.ok) {
      return NextResponse.json({ error: "The supplier photo could not be downloaded." }, { status: 502 });
    }
    const type = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const extension = SUPPLIER_IMAGE_TYPES.get(type);
    if (!extension) {
      return NextResponse.json({ error: "The supplier photo is not a JPEG, PNG, WebP or AVIF image." }, { status: 415 });
    }
    const declared = Number(response.headers.get("content-length") || 0);
    if (declared > MAX_SUPPLIER_IMAGE_BYTES) {
      return NextResponse.json({ error: "The supplier photo is larger than 5 MB." }, { status: 413 });
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length < 1 || bytes.length > MAX_SUPPLIER_IMAGE_BYTES) {
      return NextResponse.json({ error: "The supplier photo is larger than 5 MB." }, { status: 413 });
    }

    const { client, bucketName } = getS3Storage();
    const key = `products/${randomUUID()}.${extension}`;
    await client.send(new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: bytes,
      ContentType: type,
      CacheControl: "public, max-age=31536000, immutable",
      ServerSideEncryption: "AES256",
    }));
    return NextResponse.json({ success: true, key, url: `https://${cloudFrontDomain}/${key}` }, { status: 201 });
  } catch (error) {
    console.error("Zayvi supplier photo copy failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Could not copy the supplier photo. Try again, or upload your own." }, { status: 502 });
  }
}
