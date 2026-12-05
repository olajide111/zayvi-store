"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { adminStaffTasks, canReviewStaffTask, readAdminStaffSession } from "@/lib/admin-staff";
import { callZayviAwsApi } from "@/lib/aws-api";
import { getMerchantPreviewRuntime } from "@/lib/merchant-preview-runtime-config";

export async function recordStaffTaskReview(form: FormData) {
  const staff = readAdminStaffSession(await cookies());
  const runtime = getMerchantPreviewRuntime();
  const taskKey = form.get("task");
  const note = form.get("note");
  if (!staff) redirect("/admin");

  let saved = false;
  if (runtime && typeof taskKey === "string" && typeof note === "string" && canReviewStaffTask(staff.role, taskKey)) {
    try {
      const response = await callZayviAwsApi("/operations-inbox");
      const tasks = response.ok ? adminStaffTasks(staff.role, response.data) : null;
      if (tasks?.some(task => task.id === taskKey)) {
        saved = (await runtime.staffSourcing(staff, { action: "task.review", taskKey, note })) === true;
      }
    } catch {
      saved = false;
    }
  }
  revalidatePath("/admin/staff");
  redirect("/admin/staff?result=" + (saved ? "saved" : "unavailable"));
}
