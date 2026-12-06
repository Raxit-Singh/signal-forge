import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getActiveProduct, hasRole, requireWorkspace } from "@/lib/server/session";
import { readiness } from "@/lib/server/agent/tasks";
import { CLAUDE_STATE_LABEL, claudeState, publiclyReachable, type ClaudeState } from "@/lib/agent/connection-state";
import { CLAUDE_CONNECTORS_URL } from "@/components/agent/connect-claude";
import { site } from "@/lib/server/agent/http";
import { resourceUrl } from "@/lib/agent/oauth";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ai/action-form";
import { CopyBlock } from "@/components/agent/copy-block";
import { disconnectClaudeAction, revokeClaudeAccessAction } from "@/app/actions/agent";
import { formatTime } from "@/lib/format";
import { getTimeZone } from "@/lib/server/timezone";

export const metadata: Metadata = { title: "MCP" };

const TONE: Record<ClaudeState, "positive" | "warning" | "negative" | "neutral" | "info"> = {
  not_connected: "neutral", connecting: "info", connected: "positive", needs_attention: "warning", unavailable: "neutral",
};

export default async function AgentSettings() {
  const tz = await getTimeZone();
  const at = (d: string | Date) => formatTime(d, tz);
  const { workspace } = await requireWorkspace();
  const product = await getActiveProduct(workspace.id);
  const admin = createAdminClient();
  const supabase = await createClient();
  const isAdmin = hasRole(workspace.role, "admin");
  const r = await readiness(admin, workspace.id, product?.id ?? null);
  const mcp = resourceUrl(site());
  const publicSite = publiclyReachable(site());
  // A development server isn't reachable by Claude's apps, but Claude Code on the same computer can connect to it.
  const reachable = publicSite || process.env.NODE_ENV !== "production";
  const state = claudeState({ authorized: r.mcp.authorized, used: r.mcp.used, routineError: null, reachable });
  const claudeOn = state === "connected" || state === "needs_attention";
  const name = product?.name ?? "your product";

  const { data: grants } = isAdmin
    ? await supabase.from("oauth_grants").select("id, client_id, user_id, scopes, created_at, last_used_at").eq("workspace_id", workspace.id).is("revoked_at", null).order("created_at", { ascending: false })
    : { data: [] };
  const clientIds = [...new Set((grants ?? []).map((g) => g.client_id as string))];
  const { data: clients } = clientIds.length ? await admin.from("oauth_clients").select("client_id, client_name").in("client_id", clientIds) : { data: [] };
  const clientName = new Map((clients ?? []).map((c) => [c.client_id as string, c.client_name as string]));

  const apps: Array<[string, React.ReactNode]> = [
    ["Claude", <>Settings → Connectors → Add custom connector. <a className="underline underline-offset-2" href={CLAUDE_CONNECTORS_URL} target="_blank" rel="noreferrer noopener">Open</a></>],
    ["ChatGPT", "Settings → Connectors → Create (turn on Developer mode first)."],
    ["Gemini, Perplexity, Le Chat", "Add a custom MCP connector."],
    ["Cursor, VS Code", "Add an MCP server of type HTTP."],
    ["Claude Code", <code key="cc" className="font-mono">claude mcp add --transport http heardex {mcp}</code>],
  ];

  return (
    <div className="grid gap-4">
      <Card data-testid="claude-card">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            MCP
            <Badge tone={TONE[state]} data-testid="claude-state">{CLAUDE_STATE_LABEL[state]}</Badge>
          </CardTitle>
          <CardDescription>Use {name}&apos;s mentions and issues inside any AI app.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 text-[13px]">
          {state === "unavailable" && <p className="text-muted-foreground">Needs a public HTTPS address. Claude Code on this computer can still connect.</p>}
          <CopyBlock label="MCP URL" text={mcp} />
          <ul className="grid divide-y rounded-md border" aria-label="Add it to your app">
            {apps.map(([app, how]) => (
              <li key={app} className="grid gap-0.5 px-3 py-2 sm:grid-cols-[180px_1fr] sm:gap-3">
                <span className="font-medium">{app}</span>
                <span className="min-w-0 break-words text-muted-foreground">{how}</span>
              </li>
            ))}
          </ul>
          {claudeOn && r.mcp.lastUsedAt && <p className="text-xs text-muted-foreground">Last used {at(r.mcp.lastUsedAt)}.</p>}
          <p className="text-xs text-muted-foreground">Read-only. Disconnect any time.</p>
          {(claudeOn || state === "connecting") && isAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              <ActionForm action={disconnectClaudeAction} fields={{ workspaceId: workspace.id }} label="Disconnect all" variant="ghost" />
            </div>
          )}
        </CardContent>
      </Card>

      {isAdmin && (claudeOn || state === "connecting" || (grants ?? []).length > 0) && (
        <Card id="manage">
          <CardHeader>
            <CardTitle>Connected apps</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 text-[13px]">
            <ul className="divide-y rounded-md border text-xs" aria-label="AI app connections">
              {(grants ?? []).map((g) => (
                <li key={g.id as string} className="flex flex-wrap items-center gap-2 p-2">
                  <span className="font-medium">{clientName.get(g.client_id as string) ?? "AI app"}</span>
                  <span className="text-muted-foreground">approved {at(g.created_at as string)} · {g.last_used_at ? `last used ${at(g.last_used_at as string)}` : "not used yet"}</span>
                  <ActionForm action={revokeClaudeAccessAction} fields={{ workspaceId: workspace.id, grantId: g.id as string }} label="Revoke" variant="ghost" className="ml-auto" />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

    </div>
  );
}
