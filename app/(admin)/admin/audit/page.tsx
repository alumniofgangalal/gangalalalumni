import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import connectDB from "@/lib/db";
import AuditLog from "@/lib/models/AuditLog";
import { formatDate } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { PageShell, PageHeader, PageEmptyState } from "@/components/layout/Page";
import { ClipboardList } from "lucide-react";
import { I18nText } from "@/components/i18n/I18nText";

export const unstable_dynamicStaleTime = 30;

interface AuditDoc {
  _id: string;
  adminId?: { name: string; email: string };
  action: string;
  targetUserId?: { name: string; email: string };
  reason?: string;
  ip?: string;
  timestamp: string;
}

export default async function AuditLogPage() {
  const session = await auth();
  if (session?.user?.role !== "superadmin") redirect("/dashboard");

  await connectDB();
  const logs = await AuditLog.find({})
    .sort({ timestamp: -1 })
    .limit(100)
    .populate("adminId", "name email")
    .populate("targetUserId", "name email")
    .lean();

  const rows = logs as unknown as AuditDoc[];

  return (
    <PageShell className="max-w-6xl px-0">
      <PageHeader
        title={<I18nText id="adminPages.auditLogsTitle" fallback="Audit logs" />}
        description={<I18nText id="adminPages.auditLogsDesc" fallback="Recent admin actions on members and roles." />}
      />
      {rows.length === 0 ? (
        <PageEmptyState
          icon={<ClipboardList className="size-10" />}
          title={<I18nText id="adminPages.noLogEntries" fallback="No log entries yet" />}
          description={<I18nText id="adminPages.actionsAppearHere" fallback="Actions from this point forward will appear here." />}
        />
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 md:hidden">
            {rows.map((log) => (
              <article key={log._id} className="rounded-xl border bg-card p-3">
                <div className="mb-2 min-w-0">
                  <p className="text-xs text-muted-foreground">
                    <I18nText id="adminPages.admin" fallback="Admin" />
                  </p>
                  <p className="truncate text-sm font-medium">
                    {log.adminId?.name ?? <I18nText id="adminPages.system" fallback="System" />}
                  </p>
                </div>

                <div className="space-y-1.5 text-xs">
                  <p className="text-muted-foreground">
                    <span className="font-medium">
                      <I18nText id="adminPages.action" fallback="Action" />
                    </span>
                    {" : "}
                    <Badge className="ml-1 border border-primary/35 bg-primary/15 px-2 py-0.5 text-[11px] font-semibold capitalize text-primary">
                      {log.action}
                    </Badge>
                  </p>
                  <p className="text-muted-foreground">
                    <span className="font-medium">
                      <I18nText id="adminPages.target" fallback="Target" />
                    </span>
                    {" : "}
                    {log.targetUserId?.name ?? "—"}
                  </p>
                  <p className="text-muted-foreground break-words">
                    <span className="font-medium">
                      <I18nText id="adminPages.reason" fallback="Reason" />
                    </span>
                    {" : "}
                    {log.reason ?? "—"}
                  </p>
                  <p className="text-muted-foreground">
                    <span className="font-medium">
                      <I18nText id="adminPages.time" fallback="Time" />
                    </span>
                    {" : "}
                    {formatDate(log.timestamp)}
                  </p>
                </div>
              </article>
            ))}
          </div>

          <div className="-mx-1 hidden overflow-x-auto rounded-xl border md:block">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-muted/50 border-b">
                <tr>
                  <th className="sticky left-0 z-10 bg-muted/50 px-4 py-3 text-left font-medium backdrop-blur-sm">
                    <I18nText id="adminPages.admin" fallback="Admin" />
                  </th>
                  <th className="px-4 py-3 text-left font-medium">
                    <I18nText id="adminPages.action" fallback="Action" />
                  </th>
                  <th className="px-4 py-3 text-left font-medium">
                    <I18nText id="adminPages.target" fallback="Target" />
                  </th>
                  <th className="px-4 py-3 text-left font-medium">
                    <I18nText id="adminPages.reason" fallback="Reason" />
                  </th>
                  <th className="px-4 py-3 text-left font-medium">
                    <I18nText id="adminPages.time" fallback="Time" />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((log) => (
                  <tr key={log._id} className="hover:bg-muted/20">
                    <td className="sticky left-0 z-10 bg-card px-4 py-3 text-xs text-muted-foreground backdrop-blur-sm">
                      {log.adminId?.name ?? <I18nText id="adminPages.system" fallback="System" />}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="secondary" className="capitalize">
                        {log.action}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{log.targetUserId?.name ?? "—"}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground max-w-xs truncate">{log.reason ?? "—"}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(log.timestamp)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </PageShell>
  );
}
