import { createAdminClient } from "@/lib/supabase/admin";
import { connectedApps } from "@/lib/server/agent/tasks";
import { connectorRequest, investigateTargets } from "@/lib/agent/investigate";
import { InvestigateButton } from "./investigate-with-claude";

/**
 * "Investigate" on a feedback issue: opens the AI app the workspace connected through MCP, asking it to
 * read this issue through the Heardex connector. Read-only on our side.
 */
export async function AgentIssueControls({ workspaceId, clusterId, primary = false, known }: {
  workspaceId: string; clusterId: string; primary?: boolean;
  /** Pass when listing many issues, so each button doesn't query again. */
  known?: { title: string; product: string; apps: string[] };
}) {
  if (known) {
    const message = connectorRequest({ id: clusterId, title: known.title, product: known.product });
    return (
      <div data-testid="agent-controls">
        <InvestigateButton targets={investigateTargets(known.apps, message)} message={message} primary={primary} />
      </div>
    );
  }
  const admin = createAdminClient();
  const [{ data: c }, apps] = await Promise.all([
    admin.from("feedback_clusters").select("id, title, product_id").eq("id", clusterId).eq("workspace_id", workspaceId).maybeSingle(),
    connectedApps(admin, workspaceId),
  ]);
  if (!c) return null;
  const { data: p } = await admin.from("products").select("name").eq("id", c.product_id).maybeSingle();
  const product = (p?.name as string | undefined) ?? "";
  const message = connectorRequest({ id: c.id as string, title: c.title as string, product });
  return (
    <div data-testid="agent-controls">
      <InvestigateButton targets={investigateTargets(apps, message)} message={message} primary={primary} />
    </div>
  );
}
