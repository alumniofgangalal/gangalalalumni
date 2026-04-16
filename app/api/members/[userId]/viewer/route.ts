import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { auth } from "@/lib/auth";
import connectDB from "@/lib/db";
import User from "@/lib/models/User";
import Article from "@/lib/models/Article";
import { unauthorized, serverError } from "@/lib/errors";
import type { PublicMemberArticle } from "@/components/members/MemberPublicProfile";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ userId: string }> }) {
  const session = await auth();
  if (!session?.user) return unauthorized();

  const { userId } = await ctx.params;
  if (!mongoose.Types.ObjectId.isValid(userId)) {
    return NextResponse.json({ success: false, error: "Invalid member" }, { status: 400 });
  }

  try {
    await connectDB();
    const raw = await User.findOne({ _id: userId, status: "approved" })
      .select("email profile.phone")
      .lean();

    if (!raw) {
      return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
    }

    const profile = (raw.profile ?? {}) as { phone?: string };
    const articlesRaw = await Article.find({
      authorId: raw._id,
      status: "published",
      deletedAt: null,
      acl: { $in: ["public", "member"] as const },
    })
      .sort({ createdAt: -1 })
      .limit(12)
      .select("title slug excerpt coverImage tags readTime createdAt")
      .lean();

    const articles: PublicMemberArticle[] = articlesRaw.map((a) => ({
      title: String(a.title ?? ""),
      slug: String(a.slug ?? ""),
      excerpt: typeof a.excerpt === "string" ? a.excerpt : undefined,
      coverImage: typeof a.coverImage === "string" ? a.coverImage : undefined,
      tags: Array.isArray(a.tags) ? (a.tags as string[]) : undefined,
      readTime: typeof a.readTime === "number" ? a.readTime : undefined,
      createdAt: (a.createdAt as Date)?.toISOString?.() ?? new Date().toISOString(),
    }));

    return NextResponse.json({
      success: true,
      data: {
        email: String(raw.email ?? ""),
        phone: typeof profile.phone === "string" ? profile.phone : undefined,
        articles,
      },
    });
  } catch {
    return serverError();
  }
}
