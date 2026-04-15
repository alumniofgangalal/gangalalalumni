import "server-only";
import connectDB from "./db";
import User from "./models/User";
import Notice from "./models/Notice";
import Job from "./models/Job";
import Event from "./models/Event";
import en from "@/messages/en.json";
import type { AclLevel } from "./rag";

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const MEMBER_STOP_WORDS =
  /^(who|what|when|where|which|how|are|the|and|for|with|from|about|tell|me|our|any|some|list|show|find|search|alumni|member|members|people|names|all|give|can|you|please|want|know|there|have|in|become|join|register|registration|signup|sign|up|project|network|this)$/i;
const SHORT_PROFESSION_TOKENS = new Set(["ca", "cs", "hr", "qa", "ui", "ux", "it", "pm"]);
const PROFESSION_SYNONYMS: Record<string, string[]> = {
  ca: ["chartered accountant", "accountant", "ca"],
  accountant: ["chartered accountant", "accountant", "ca"],
  developer: ["developer", "software engineer", "engineer"],
  engineer: ["engineer", "developer", "software engineer"],
};
const PROFESSION_HINT_WORDS = new Set([
  "ca",
  "accountant",
  "chartered",
  "engineer",
  "developer",
  "doctor",
  "teacher",
  "lawyer",
  "designer",
  "manager",
  "finance",
  "hr",
  "qa",
  "ui",
  "ux",
  "it",
  "pm",
]);

function unique(values: string[]) {
  return [...new Set(values)];
}

function extractMemberSearchTerms(message: string) {
  const raw = message
    .toLowerCase()
    .split(/\W+/)
    .filter(Boolean)
    .filter((w) => (w.length > 2 || SHORT_PROFESSION_TOKENS.has(w)) && !MEMBER_STOP_WORDS.test(w))
    .slice(0, 8);

  const expanded = unique(
    raw.flatMap((w) => {
      const aliases = PROFESSION_SYNONYMS[w] ?? [];
      return [w, ...aliases];
    })
  );
  return { raw, expanded };
}

/** Keyword / batch-aware member lookup to supplement vector RAG. */
export async function searchMembersStructured(message: string, limit: number): Promise<string> {
  const trimmed = message.trim();
  if (trimmed.length < 2) return "";

  await connectDB();

  const yearMatch = trimmed.match(/\b(19|20)\d{2}\b/);
  const { expanded: words } = extractMemberSearchTerms(trimmed);

  if (!yearMatch && words.length === 0) return "";

  const orClause = (w: string) => {
    const rx = new RegExp(escapeRegex(w), "i");
    return [
      { name: rx },
      { "profile.profession": rx },
      { "profile.city": rx },
      { "profile.company": rx },
      { "profile.country": rx },
    ];
  };

  let filter: Record<string, unknown>;
  if (yearMatch && words.length > 0) {
    filter = {
      status: "approved",
      $and: [
        { "profile.slcSeeBatch": parseInt(yearMatch[0], 10) },
        { $or: words.flatMap(orClause) },
      ],
    };
  } else if (yearMatch) {
    filter = { status: "approved", "profile.slcSeeBatch": parseInt(yearMatch[0], 10) };
  } else {
    filter = { status: "approved", $or: words.flatMap(orClause) };
  }

  const users = await User.find(filter).sort({ name: 1 }).limit(limit).select("name profile").lean();

  const rows = users as {
    name: string;
    profile?: {
      profession?: string;
      company?: string;
      city?: string;
      country?: string;
      slcSeeBatch?: number;
      schoolPeriod?: string;
    };
  }[];

  if (rows.length === 0) return "";

  const lines = rows.map((u, i) => {
    const p = u.profile ?? {};
    const bits = [
      p.profession && `Profession: ${p.profession}`,
      p.company && `Organization: ${p.company}`,
      p.city && `Location: ${p.city}${p.country ? `, ${p.country}` : ""}`,
      p.slcSeeBatch != null && `SLC/SEE batch: ${p.slcSeeBatch}`,
      p.schoolPeriod && `School period: ${p.schoolPeriod}`,
    ].filter(Boolean);
    const q = encodeURIComponent(u.name.split(" ")[0] ?? u.name);
    return `[M${i + 1}] MEMBER: ${u.name}\n${bits.join(" · ")}\nDirectory: /members?q=${q}`;
  });

  return `Member directory matches (structured search):\n${lines.join("\n\n")}`;
}

export async function fetchNoticesContext(): Promise<string> {
  await connectDB();
  const now = new Date();
  const notices = await Notice.find({
    isActive: true,
    deletedAt: null,
    $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
  })
    .sort({ sortOrder: -1, createdAt: -1 })
    .limit(6)
    .select("title body linkUrl linkLabel")
    .lean();

  if (notices.length === 0) return "";

  const blocks = notices.map((n, i) => {
    const link =
      n.linkUrl && typeof n.linkUrl === "string"
        ? `\nLink: ${n.linkUrl}${n.linkLabel ? ` (${n.linkLabel})` : ""}`
        : "";
    const body = String(n.body ?? "").slice(0, 500);
    return `[N${i + 1}] NOTICE: ${n.title}\n${body}${link}`;
  });

  return `Active site notices:\n${blocks.join("\n\n")}`;
}

export async function fetchAboutUsContext(): Promise<string> {
  const about = en.aboutPage;
  const objectiveLines = about.objectives.slice(0, 5).map((item, i) => `[O${i + 1}] ${item}`);
  const workLines = about.works.slice(0, 6).map((item, i) => `[W${i + 1}] ${item}`);

  return [
    "About the community and school:",
    `[A1] ${about.schoolLabel} - ${about.title}`,
    `[A2] ${about.establishedTitle}: ${about.establishedBody}`,
    `[A3] ${about.namingTitle}: ${about.namingBody}`,
    `[A4] ${about.leadershipTitle}: ${about.leadershipBody}`,
    `[A5] ${about.achievementTitle}: ${about.achievementBody}`,
    `[A6] ${about.infrastructureTitle}: ${about.infrastructureBody}`,
    `[A7] ${about.forumTitle} - ${about.forumBackgroundTitle}: ${about.forumBackgroundBody}`,
    "Forum objectives:",
    ...objectiveLines,
    "Major works completed:",
    ...workLines,
    "Reference page: /about",
  ].join("\n");
}

const PUBLIC_FAQ: Array<{ q: string; a: string }> = [
  {
    q: "How does this alumni platform work?",
    a: "This platform connects alumni through member profiles, articles, events, jobs, mentorship, and notices. Public users can browse key sections, while approved members get richer directory and contribution access.",
  },
  {
    q: "How can I become a member?",
    a: "Use Google sign-in to register. New signups require admin verification before full member access is enabled.",
  },
  {
    q: "Can I post an article as a public user?",
    a: "Public users can browse content. To publish, sign in and use your dashboard. Submissions are reviewed by admins before public publishing.",
  },
  {
    q: "How can I write and post an article?",
    a: "After sign-in, open your dashboard and create an article draft. Submit it for review. Once approved by admin, it appears in public article listings.",
  },
  {
    q: "What are admin roles here?",
    a: "Admins handle verification, moderation of member-submitted content, notices, and related management tasks. Superadmins have higher-level administrative control.",
  },
];

const MEMBER_FAQ: Array<{ q: string; a: string }> = [
  {
    q: "How does the platform work for approved members?",
    a: "Approved members can maintain richer profiles, contribute articles, post jobs where allowed, and enable mentorship availability from dashboard settings.",
  },
  {
    q: "How do I improve visibility in member search?",
    a: "Keep your profile complete with profession, company, city, country, batch/year details, and a clear bio. This improves both directory and chatbot match quality.",
  },
  {
    q: "How do article approvals work?",
    a: "Member-submitted articles usually go to review. Admins can approve, reject, or request updates. Approved items appear publicly.",
  },
];

export async function fetchPrivateFaqContext(acl: AclLevel): Promise<string> {
  const rows = acl === "member" ? [...PUBLIC_FAQ, ...MEMBER_FAQ] : PUBLIC_FAQ;
  const items = rows.map((entry, idx) => `[F${idx + 1}] Q: ${entry.q}\nA: ${entry.a}`);
  return [
    "Private FAQ knowledge base (RAG-only, not a public page):",
    ...items,
    "Use this FAQ when relevant to onboarding, membership, article posting, admin roles, and platform usage.",
  ].join("\n");
}

function aclFilter(acl: AclLevel) {
  return acl === "member" ? { $in: ["public", "member"] as const } : ("public" as const);
}

export function isLatestOverviewIntent(message: string): boolean {
  const text = message.toLowerCase();
  const asksLatest = /(latest|recent|current|new)/.test(text);
  const asksTarget = /(jobs?|events?|notices?|updates?)/.test(text);
  const asksOverview = /(show|list|give|tell|summary|summarize|what|any)/.test(text);
  return asksTarget && (asksLatest || asksOverview);
}

export async function buildLatestOverviewReply(acl: AclLevel): Promise<string> {
  await connectDB();
  const now = new Date();
  const access = aclFilter(acl);

  const [jobs, events, notices] = await Promise.all([
    Job.find({
      status: "published",
      deletedAt: null,
      acl: access,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    })
      .sort({ createdAt: -1 })
      .limit(5)
      .select("title company location type slug")
      .lean(),
    Event.find({
      status: "published",
      deletedAt: null,
      acl: access,
      endDate: { $gte: now },
    })
      .sort({ startDate: 1 })
      .limit(5)
      .select("title venue startDate slug")
      .lean(),
    Notice.find({
      isActive: true,
      deletedAt: null,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    })
      .sort({ sortOrder: -1, createdAt: -1 })
      .limit(5)
      .select("title body linkUrl linkLabel")
      .lean(),
  ]);

  const lines: string[] = ["Here are the latest items available right now:"];

  lines.push("\nJobs:");
  if (jobs.length === 0) {
    lines.push("- No active job listings found.");
  } else {
    for (const j of jobs) {
      lines.push(`- ${j.title} at ${j.company} (${j.location} · ${j.type})`);
      lines.push(`  Link: /jobs#${j.slug}`);
    }
  }

  lines.push("\nEvents:");
  if (events.length === 0) {
    lines.push("- No upcoming events found.");
  } else {
    for (const e of events) {
      const date = new Date(e.startDate).toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
      lines.push(`- ${e.title} (${date}) at ${e.venue}`);
      lines.push(`  Link: /events#${e.slug}`);
    }
  }

  lines.push("\nNotices:");
  if (notices.length === 0) {
    lines.push("- No active notices found.");
  } else {
    for (const n of notices) {
      const shortBody = String(n.body ?? "").replace(/\s+/g, " ").trim().slice(0, 180);
      lines.push(`- ${n.title}${shortBody ? `: ${shortBody}${shortBody.length >= 180 ? "..." : ""}` : ""}`);
      if (n.linkUrl) {
        lines.push(`  Link: ${n.linkUrl}${n.linkLabel ? ` (${n.linkLabel})` : ""}`);
      }
    }
  }

  lines.push("\nIf you want, I can also filter by skill, location, or date.");
  return lines.join("\n");
}

export function isMemberProfessionIntent(message: string): boolean {
  const text = message.toLowerCase();
  if (!/(member|members|alumni|people)/.test(text)) return false;
  if (!/(find|list|show|any|who|which)/.test(text)) return false;
  const { expanded } = extractMemberSearchTerms(text);
  return expanded.some((word) => PROFESSION_HINT_WORDS.has(word));
}

export function isMembershipOnboardingIntent(message: string): boolean {
  const text = message.toLowerCase();
  const asksJoin = /(become|join|register|registration|signup|sign up|apply)/.test(text);
  const asksMember = /(member|membership|network|community|project)/.test(text);
  return asksJoin && asksMember;
}

export function buildMembershipOnboardingReply(): string {
  return [
    "To become a member in this alumni network:",
    "- Sign in with your Google account from the site login page.",
    "- Complete your profile details after signing in.",
    "- Your account then goes to admin verification.",
    "- Once approved, you get full member access (directory, contributions, mentorship/profile features).",
    "",
    "If you already signed up and are waiting, please allow time for admin review.",
  ].join("\n");
}

export async function buildMemberProfessionReply(message: string, limit = 8): Promise<string> {
  await connectDB();
  const { expanded } = extractMemberSearchTerms(message);
  if (expanded.length === 0) {
    return "I could not detect a profession or keyword to search members. Try: \"Any CA members?\" or \"Find accountant members\".";
  }

  const ors = expanded.flatMap((term) => {
    const rx = new RegExp(escapeRegex(term), "i");
    return [{ name: rx }, { "profile.profession": rx }, { "profile.company": rx }, { "profile.bio": rx }];
  });

  const users = await User.find({ status: "approved", $or: ors })
    .sort({ name: 1 })
    .limit(limit)
    .select("name profile")
    .lean();

  if (users.length === 0) {
    return `I could not find matching members for "${expanded[0]}". Try broader terms like "accountant", "finance", or "chartered accountant".`;
  }

  const rows = users as Array<{
    name: string;
    profile?: { profession?: string; company?: string; city?: string; country?: string; slcSeeBatch?: number };
  }>;

  const lines = rows.map((u) => {
    const p = u.profile ?? {};
    const parts = [
      p.profession && `Profession: ${p.profession}`,
      p.company && `Organization: ${p.company}`,
      (p.city || p.country) && `Location: ${[p.city, p.country].filter(Boolean).join(", ")}`,
      p.slcSeeBatch != null && `Batch: ${p.slcSeeBatch}`,
    ].filter(Boolean);
    const q = encodeURIComponent(u.name.split(" ")[0] ?? u.name);
    return `- ${u.name}${parts.length > 0 ? ` (${parts.join(" · ")})` : ""}\n  Directory: /members?q=${q}`;
  });

  return [`I found ${rows.length} matching member${rows.length > 1 ? "s" : ""}:`, ...lines].join("\n");
}

/** Keyword search over published job listings (supplements vector RAG). */
export async function searchJobsStructured(message: string, limit: number): Promise<string> {
  const trimmed = message.trim();
  if (trimmed.length < 2) return "";

  const words = trimmed
    .toLowerCase()
    .split(/\W+/)
    .filter(
      (w) =>
        w.length > 2 &&
        !/^(who|what|when|where|which|how|are|the|and|for|with|from|about|tell|me|our|any|some|list|show|find|search|job|jobs|opening|openings|work|career|careers|hiring|please|can|you)$/i.test(
          w
        )
    )
    .slice(0, 8);

  if (words.length === 0) return "";

  await connectDB();

  const ors = words.flatMap((w) => {
    const rx = new RegExp(escapeRegex(w), "i");
    return [
      { title: rx },
      { description: rx },
      { company: rx },
      { location: rx },
      { educationOrSkills: rx },
    ];
  });

  const jobs = await Job.find({
    status: "published",
    deletedAt: null,
    $or: ors,
  })
    .sort({ createdAt: -1 })
    .limit(limit)
    .select("title slug company location type salary description")
    .lean();

  if (jobs.length === 0) return "";

  const lines = jobs.map((j, i) => {
    const desc = String(j.description ?? "").slice(0, 220).trim();
    return `[J${i + 1}] JOB: ${j.title} at ${j.company}\n${j.location} · ${j.type}${j.salary ? ` · ${j.salary}` : ""}\n${desc}${desc.length >= 220 ? "…" : ""}\nLink: /jobs#${j.slug}`;
  });

  return `Job board matches (keyword search):\n${lines.join("\n\n")}`;
}
