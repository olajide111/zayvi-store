import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";
import { readSquareSandboxRefund } from "@/lib/merchant-square-preview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }

  const { id } = await context.params;
  const result = await callZayviAwsApi("/returns/" + encodeURIComponent(id));

  if (!result.ok) {
    const backend =
      result.data && typeof result.data === "object"
        ? (result.data as { error?: unknown }).error
        : undefined;

    return NextResponse.json(
      {
        error:
          typeof backend === "string"
            ? backend
            : "Unable to load return.",
      },
      { status: result.status || 502 }
    );
  }

  return NextResponse.json(result.data);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }

  const { id } = await context.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid return update." }, { status: 400 });
  }

  if (body && typeof body === "object" && "action" in body && body.action === "reconcile_refund") {
    const reference = "providerRefundReference" in body && typeof body.providerRefundReference === "string"
      ? body.providerRefundReference.trim()
      : "";
    const square = "provider" in body && body.provider === "square";
    body = { action: "reconcile_refund", providerRefundReference: reference };
    if (square) {
      try {
        const evidence = await readSquareSandboxRefund(reference);
        if (!evidence) {
          return NextResponse.json({ error: "Enter a completed UK Square Sandbox refund reference." }, { status: 409 });
        }
        body = { action: "reconcile_refund", providerRefundReference: reference, verifiedSquareRefund: evidence };
      } catch {
        return NextResponse.json({ error: "Square Sandbox refund could not be retrieved. Check the reference and retry." }, { status: 502 });
      }
    }
  }

  const result = await callZayviAwsApi("/returns/" + encodeURIComponent(id), {
    method: "PATCH",
    body,
  });

  if (!result.ok) {
    const backend =
      result.data && typeof result.data === "object"
        ? (result.data as { error?: unknown }).error
        : undefined;

    return NextResponse.json(
      {
        error:
          typeof backend === "string"
            ? backend
            : "Unable to update return.",
      },
      { status: result.status || 502 }
    );
  }

  return NextResponse.json(result.data);
}
