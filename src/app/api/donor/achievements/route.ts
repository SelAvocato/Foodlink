import { NextResponse } from "next/server";
import { safeErrorSummary } from "@/lib/safe-error";
import { AuthorizationError, requireRole } from "@/server/auth/require-role";
import { getDonorAchievements } from "@/server/donor/donor-achievements";
import { prismaDonorAchievementsStore } from "@/server/donor/prisma-donor-achievements-store";
import { authErrorResponse, errorResponse } from "@/server/http/errors";

export const runtime = "nodejs";

/** The signed-in Donor's totals, earned badges and progress toward the other badges. */
export async function GET() {
  try {
    // Role first: nothing else is read before the Donor is verified.
    const actor = await requireRole(["DONOR"]);

    // The user id comes from the session only: there is no id in the URL, no query
    // and no body, so only the session donor's own achievements are ever read.
    const achievements = await getDonorAchievements(
      { store: prismaDonorAchievementsStore },
      { userId: actor.id },
    );

    return NextResponse.json(achievements, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return authErrorResponse(error);
    }
    // A safe summary only: never the rows or their values.
    console.error("Donor achievements read failed", { ...safeErrorSummary(error) });
    return errorResponse("INTERNAL_ERROR", "The achievements could not be loaded.", 500);
  }
}
