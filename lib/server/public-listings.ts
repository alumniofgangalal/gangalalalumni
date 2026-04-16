import connectDB from "@/lib/db";
import Article from "@/lib/models/Article";
import Event from "@/lib/models/Event";
import Job from "@/lib/models/Job";
import User from "@/lib/models/User";
import { unstable_cache } from "next/cache";
import { escapeRegex } from "@/lib/utils";

const PUBLIC_LISTING_REVALIDATE_SECONDS = 300;

const getCachedActivePublishedJobsCount = unstable_cache(
  async () => {
    await connectDB();
    const now = new Date();
    return Job.countDocuments({
      status: "published",
      deletedAt: null,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    });
  },
  ["active-published-jobs-count"],
  { revalidate: PUBLIC_LISTING_REVALIDATE_SECONDS }
);

const getCachedArticlesListing = unstable_cache(
  async (page: number, limit: number, tag: string, q: string) => {
    await connectDB();

    const filter: Record<string, unknown> = { status: "published", deletedAt: null };
    if (tag) filter.tags = tag;
    if (q.trim()) {
      const trimmed = q.trim();
      const tokens = trimmed.split(/\s+/).filter(Boolean);
      const authorIds =
        tokens.length > 0
          ? await User.find({
              status: "approved",
              $and: tokens.map((t) => ({ name: new RegExp(escapeRegex(t), "i") })),
            }).distinct("_id")
          : [];
      if (authorIds.length > 0) {
        filter.$or = [{ $text: { $search: trimmed } }, { authorId: { $in: authorIds } }];
      } else {
        filter.$text = { $search: trimmed };
      }
    }

    const [articles, total] = await Promise.all([
      Article.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate("authorId", "name image")
        .select("title slug excerpt coverImage tags readTime createdAt authorId")
        .lean(),
      Article.countDocuments(filter),
    ]);

    return {
      articles: JSON.parse(JSON.stringify(articles)) as unknown[],
      meta: { page, limit, total },
    };
  },
  ["public-articles-listing"],
  { revalidate: PUBLIC_LISTING_REVALIDATE_SECONDS }
);

const getCachedJobsListing = unstable_cache(
  async (page: number, limit: number, type: string, q: string) => {
    await connectDB();
    const now = new Date();
    const filter: Record<string, unknown> = {
      status: "published",
      deletedAt: null,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    };
    if (type) filter.type = type;
    if (q.trim()) {
      filter.$or = [
        { title: { $regex: q, $options: "i" } },
        { company: { $regex: q, $options: "i" } },
        { location: { $regex: q, $options: "i" } },
        { description: { $regex: q, $options: "i" } },
        { tags: { $in: [new RegExp(q, "i")] } },
      ];
    }

    const [jobs, total] = await Promise.all([
      Job.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select("title slug company location type salary applyUrl applyEmail applyPhone tags educationOrSkills expiresAt")
        .lean(),
      Job.countDocuments(filter),
    ]);

    return {
      jobs: JSON.parse(JSON.stringify(jobs)) as unknown[],
      meta: { page, limit, total },
    };
  },
  ["public-jobs-listing"],
  { revalidate: PUBLIC_LISTING_REVALIDATE_SECONDS }
);

const getCachedEventsListing = unstable_cache(
  async (page: number, limit: number, q: string) => {
    await connectDB();
    const now = new Date();

    const baseFilter = { status: "published" as const, deletedAt: null, endDate: { $gte: now } };
    const filter =
      q.trim().length > 0
        ? {
            ...baseFilter,
            $or: [
              { title: new RegExp(escapeRegex(q), "i") },
              { description: new RegExp(escapeRegex(q), "i") },
              { venue: new RegExp(escapeRegex(q), "i") },
              { tags: new RegExp(escapeRegex(q), "i") },
            ],
          }
        : baseFilter;

    const [events, total] = await Promise.all([
      Event.find(filter)
        .sort({ startDate: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select("title slug description startDate venue capacity tags")
        .lean(),
      Event.countDocuments(filter),
    ]);

    return {
      events: JSON.parse(JSON.stringify(events)) as unknown[],
      meta: { page, limit, total },
    };
  },
  ["public-events-listing"],
  { revalidate: PUBLIC_LISTING_REVALIDATE_SECONDS }
);

export async function getArticlesListing(input: {
  page?: number;
  limit?: number;
  tag?: string | null;
  q?: string | null;
}) {
  const page = Math.max(1, input.page ?? 1);
  const limit = Math.min(50, input.limit ?? 20);
  const tag = input.tag?.trim() ?? "";
  const q = input.q?.trim() ?? "";
  return getCachedArticlesListing(page, limit, tag, q);
}

export async function getJobsListing(input: {
  page?: number;
  limit?: number;
  type?: string | null;
  q?: string | null;
}) {
  const page = Math.max(1, input.page ?? 1);
  const limit = Math.min(50, input.limit ?? 20);
  const type = input.type?.trim() ?? "";
  const q = input.q?.trim() ?? "";
  return getCachedJobsListing(page, limit, type, q);
}

/** Published jobs still open for applications (not past `expiresAt` when set). */
export async function countActivePublishedJobs(): Promise<number> {
  return getCachedActivePublishedJobsCount();
}

export async function getEventsListing(input: { page?: number; limit?: number; q?: string | null }) {
  const page = Math.max(1, input.page ?? 1);
  const limit = Math.min(80, Math.max(1, input.limit ?? 20));
  const q = input.q?.trim() ?? "";
  return getCachedEventsListing(page, limit, q);
}
