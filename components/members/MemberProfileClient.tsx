"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { MemberPublicProfile, type PublicMemberData, type PublicMemberArticle } from "@/components/members/MemberPublicProfile";

type ViewerPayload = {
  email: string;
  phone?: string;
  articles: PublicMemberArticle[];
};

export function MemberProfileClient({
  userId,
  publicMember,
  publicArticles,
}: {
  userId: string;
  publicMember: PublicMemberData;
  publicArticles: PublicMemberArticle[];
}) {
  const { status } = useSession();
  const [viewer, setViewer] = useState<ViewerPayload | null>(null);

  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/members/${userId}/viewer`, { credentials: "include" });
        const json = (await res.json()) as { success?: boolean; data?: ViewerPayload };
        if (!cancelled && res.ok && json.success && json.data) {
          setViewer(json.data);
        }
      } catch {
        if (!cancelled) setViewer(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, status]);

  const isLoggedIn = status === "authenticated";
  const member: PublicMemberData = viewer
    ? {
        ...publicMember,
        email: viewer.email,
        profile: {
          ...publicMember.profile,
          phone: viewer.phone ?? publicMember.profile.phone,
        },
      }
    : publicMember;

  const articles = viewer?.articles ?? publicArticles;

  return <MemberPublicProfile member={member} articles={articles} isLoggedIn={isLoggedIn} />;
}
