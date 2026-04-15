import { NextResponse } from "next/server";
import { requireAuth, isAdmin } from "@/lib/auth-guard";
import { forbidden, serverError, tooManyRequests } from "@/lib/errors";
import connectDB from "@/lib/db";
import Contact, { CONTACT_PENDING_STATUS_VALUES } from "@/lib/models/Contact";
import { applyRateLimit, adminLimiter } from "@/lib/ratelimit";
import { unstable_cache } from "next/cache";

const getCachedPendingContactsCount = unstable_cache(
  async () => {
    await connectDB();
    return Contact.countDocuments({
      status: { $in: [...CONTACT_PENDING_STATUS_VALUES] },
    });
  },
  ["admin-contacts-pending-count"],
  { revalidate: 15 }
);

export async function GET() {
  try {
    const session = await requireAuth();
    if (!isAdmin(session)) return forbidden();

    const limited = await applyRateLimit(adminLimiter, session.user!.id!);
    if (limited) return tooManyRequests();

    const pending = await getCachedPendingContactsCount();

    return NextResponse.json({ success: true, data: { pending } });
  } catch {
    return serverError();
  }
}
