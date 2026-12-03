import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";
import { returnedKredalOrderId } from "@/lib/kredal-test-return";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }

  const values = request.nextUrl.searchParams.getAll("order_id");
  const orderId = returnedKredalOrderId(values[0]);
  if (values.length > 0 && (values.length !== 1 || !orderId)) {
    return NextResponse.json({ error: "A valid order id is required." }, { status: 400 });
  }
  const params = new URLSearchParams();
  if (orderId) params.set("order_id", orderId);
  if (request.nextUrl.searchParams.get("queue") === "refunds") params.set("queue", "refunds");
  const result = await callZayviAwsApi(params.size ? `/returns?${params}` : "/returns");

  if (!result.ok) {
    return NextResponse.json(
      {
        error: "Unable to load returns and refunds from AWS.",
        backendStatus: result.status,
      },
      { status: result.status || 502 }
    );
  }

  return NextResponse.json(result.data);
}


export async function POST(request: NextRequest) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid return request." }, { status: 400 });
  }

  const result = await callZayviAwsApi("/returns", {
    method: "POST",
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
            : "Unable to create return.",
      },
      { status: result.status || 502 }
    );
  }

  return NextResponse.json(result.data, { status: 201 });
}
