import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getActiveProduct, hasRole, requireWorkspace } from "@/lib/server/session";
import { readiness } from "@/lib/server/agent/tasks";
import { CLAUDE_STATE_LABEL, claudeState, publiclyReachable, type ClaudeState } from "@/lib/agent/connection-state";
import { CLAUDE_CONNECTORS_URL, ConnectClaude } from "@/components/agent/connect-claude";
import { site } from "@/lib/server/agent/http";
import { resourceUrl } from "@/lib/agent/oauth";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { ActionForm } from "@/components/ai/action-form";
import { CopyBlock } from "@/components/agent/copy-block";
import { disconnectClaudeAction, revokeClaudeAccessAction } from "@/app/actions/agent";
import { formatTime } from "@/lib/format";
import { getTimeZone } from "@/lib/server/timezone";

export const metadata: Metadata = { title: "AI apps" };

const TONE: Record<ClaudeState, "positive" | "warning" | "negative" | "neutral" | "info"> = {
  not_connected: "neutral", connecting: "info", connected: "positive", needs_attention: "warning", unavailable: "neutral",
};

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="flex flex-wrap justify-between gap-2 py-1"><dt className="text-muted-foreground">{label}</dt><dd>{value}</dd></div>;
}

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
  const examples = [
    `What are the top complaints about ${name} this week?`,
    `Summarize the bug reports about ${name} and where they come from.`,
    `Which platforms talk about ${name} the most?`,
  ];

  const { data: grants } = isAdmin
    ? await supabase.from("oauth_grants").select("id, client_id, user_id, scopes, created_at, last_used_at").eq("workspace_id", workspace.id).is("revoked_at", null).order("created_at", { ascending: false })
    : { data: [] };
  const clientIds = [...new Set((grants ?? []).map((g) => g.client_id as string))];
  const { data: clients } = clientIds.length ? await admin.from("oauth_clients").select("client_id, client_name").in("client_id", clientIds) : { data: [] };
  const clientName = new Map((clients ?? []).map((c) => [c.client_id as string, c.client_name as string]));

  return (
    <div className="grid gap-4">
      <Card data-testid="claude-card">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            Connect your AI app
            <Badge tone={TONE[state]} data-testid="claude-state">{CLAUDE_STATE_LABEL[state]}</Badge>
          </CardTitle>
          <CardDescription>
            Heardex is an MCP connector, so any AI app that supports connectors can read {name}&apos;s feedback and issues: Claude,
            ChatGPT, Gemini, Cursor, VS Code (Copilot), Perplexity, Le Chat and more, on your own plan with that app.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 text-[13px]">
          {state === "unavailable" && (
            <p className="text-muted-foreground">
              AI apps can&apos;t reach this Heardex server yet: it needs a public HTTPS address. Claude Code on this computer can still connect — see below.
            </p>
          )}
          {!publicSite && state !== "unavailable" && !claudeOn && (
            <p className="text-xs text-muted-foreground">Development server: hosted AI apps can&apos;t reach {site()}, so connect with Claude Code on this computer (see “Other apps”).</p>
          )}
          {state === "connecting" && <p className="text-muted-foreground">You approved access. Waiting for the app to connect — this page updates on its own.</p>}

          <div className="flex flex-wrap items-center gap-2">
            {!claudeOn && state !== "unavailable" && <ConnectClaude address={mcp} state={state} />}
            {claudeOn && (
              <Button asChild size="sm">
                <a href="https://claude.ai/new" target="_blank" rel="noreferrer noopener">Open Claude <ExternalLink aria-hidden /></a>
              </Button>
            )}
            {claudeOn && r.mcp.lastUsedAt && <span className="text-xs text-muted-foreground">An AI app last read Heardex {at(r.mcp.lastUsedAt)}.</span>}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <section className="grid content-start gap-1.5 rounded-md border p-3">
              <h3 className="font-medium">Investigate issues in your code (Claude)</h3>
              <p className="text-muted-foreground">
                “Investigate with Claude” on a bug, complaint or feature request opens Claude ready to go: it reads the issue and every report
                through Heardex, finds the cause in your code and suggests a fix. It asks before changing anything.
              </p>
            </section>
            <section className="grid content-start gap-1.5 rounded-md border p-3" data-testid="claude-examples">
              <h3 className="font-medium">Ask your AI about your feedback</h3>
              <ul className="grid gap-1 text-muted-foreground">
                {examples.map((e) => <li key={e}>“{e}”</li>)}
              </ul>
            </section>
          </div>

          <p className="text-xs text-muted-foreground">
            Read-only: a connected app sees only this workspace and can&apos;t change anything in Heardex. Disconnect any time; access stops at once.
          </p>

          {(claudeOn || state === "connecting") && isAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              <a href="#manage" className="inline-flex h-8 items-center rounded-md border px-3 text-[13px] hover:bg-muted">Manage connection</a>
              <ActionForm action={disconnectClaudeAction} fields={{ workspaceId: workspace.id }} label="Disconnect" variant="ghost" />
            </div>
          )}

          <details className="rounded-md border p-3 text-xs" data-testid="claude-fallback">
            <summary className="cursor-pointer text-[13px] font-medium">Other apps, and trouble connecting</summary>
            <div className="mt-3 grid gap-3">
              <CopyBlock label="Connector URL (MCP)" text={mcp} />
              <ul className="grid list-disc gap-1 pl-4 text-muted-foreground">
                <li>ChatGPT, Gemini, Perplexity, Le Chat: add a custom connector (MCP) in the app&apos;s connector settings, paste the URL and choose OAuth sign-in if asked. ChatGPT needs Developer mode turned on first.</li>
                <li>Cursor, VS Code (Copilot) and other editors: add an MCP server of type HTTP with this URL.</li>
                <li>Claude: <a className="underline underline-offset-2" href={CLAUDE_CONNECTORS_URL} target="_blank" rel="noreferrer noopener">Customize → Connectors</a> → Add → Custom connector, paste the URL. Leave the advanced OAuth settings empty.</li>
                <li>Team and Enterprise plans: an owner first adds the connector for the organization; then each member connects it.</li>
                <li>Free Claude plans can add one custom connector.</li>
                <li>Claude Code: <code className="font-mono">claude mcp add --transport http heardex {mcp}</code>, then run <code className="font-mono">/mcp</code> to sign in.</li>
                <li>Hosted AI apps connect from their own cloud, so Heardex must be at a public HTTPS address{publicSite ? " (it is)" : " (this server isn't)"}.</li>
              </ul>
            </div>
          </details>
        </CardContent>
      </Card>

      {isAdmin && (claudeOn || state === "connecting" || (grants ?? []).length > 0) && (
        <Card id="manage">
          <CardHeader>
            <CardTitle>Manage connection</CardTitle>
            <CardDescription>Each AI app account that was approved for this workspace. Revoking stops it at once.</CardDescription>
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
            <dl className="divide-y text-xs" aria-label="Connection details" data-testid="agent-readiness">
              <Detail label="Access approved" value={r.mcp.authorized ? "Yes" : "No"} />
              <Detail label="An app has connected" value={r.mcp.used ? `Yes · ${at(r.mcp.lastUsedAt!)}` : "Not yet"} />
            </dl>
          </CardContent>
        </Card>
      )}

    </div>
  );
}
