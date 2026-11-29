import { createMcpHandler } from "@modelcontextprotocol/server";
import { wwwAuthenticate } from "@/lib/agent/oauth";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateAccessToken } from "@/lib/server/agent/oauth-store";
import { buildMcpServer } from "@/lib/server/agent/mcp";
import { site } from "@/lib/server/agent/http";

// Heardex remote MCP server (Streamable HTTP, stateless: a fresh server per
// request, scoped to the workspace of the bearer token). Serves the 2026-07-28
// protocol and, per request, the 2025-era versions older clients still send. Unauthenticated requests
// get 401 with a resource_metadata pointer, which starts Claude's OAuth flow.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handle(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const token = /^Bearer\s+(\S+)$/i.exec(auth)?.[1];
  const admin = createAdminClient();
  const who = token ? await validateAccessToken(admin, token) : null;
  if (!who) {
    return new Response(JSON.stringify({ error: "invalid_token", error_description: "Sign in to Heardex to use this connector." }), {
      status: 401,
      headers: { "content-type": "application/json", "www-authenticate": wwwAuthenticate(site(), token ? "invalid_token" : undefined) },
    });
  }
  const handler = createMcpHandler(() => buildMcpServer(admin, who));
  try {
    return await handler.fetch(req, { authInfo: { token: token!, clientId: who.clientId, scopes: who.scopes, expiresAt: who.expiresAt } });
  } finally {
    // Stateless: nothing to keep between requests.
    void handler.close();
  }
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
