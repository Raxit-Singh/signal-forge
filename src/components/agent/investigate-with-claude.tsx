"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/overlays";
import type { InvestigateTarget } from "@/lib/agent/investigate";

/**
 * "Investigate" on an issue: opens the AI app connected through MCP with the request typed in, and copies it
 * (not every app documents a typed-in link). With several apps connected, the rest are in a menu.
 * With none, it leads to setting up MCP.
 */
export function InvestigateButton({ targets, message, primary = false }: { targets: InvestigateTarget[]; message: string; primary?: boolean }) {
  const [note, setNote] = useState<string | null>(null);
  const variant = primary ? "default" : "secondary";

  if (targets.length === 0) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button asChild size="sm" variant={variant} className="w-fit max-sm:min-h-11" data-testid="investigate-claude">
          <Link href="/settings/agent"><Sparkles aria-hidden />Investigate with AI</Link>
        </Button>
        <Link href="/settings/agent" className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground">Set up MCP first (one time)</Link>
      </div>
    );
  }

  const open = (t: InvestigateTarget) => {
    // Open first, synchronously in the click, so pop-up blockers allow it.
    if (t.url) window.open(t.url, t.url.startsWith("http") ? "_blank" : "_self", "noopener,noreferrer");
    navigator.clipboard.writeText(message).then(
      () => setNote(t.url ? `Opened in ${t.app}. If the request isn't there, paste it: it's copied.` : `Copied. Paste it in ${t.app}.`),
      () => setNote(t.url ? `Opened in ${t.app}.` : null),
    );
  };
  const [first, ...rest] = targets as [InvestigateTarget, ...InvestigateTarget[]];

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center">
        <Button type="button" size="sm" variant={variant} className={rest.length ? "w-fit rounded-r-none max-sm:min-h-11" : "w-fit max-sm:min-h-11"}
          onClick={() => open(first)} data-testid="investigate-claude">
          <Sparkles aria-hidden />Investigate in {first.app}
        </Button>
        {rest.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" variant={variant} className="rounded-l-none border-l border-l-background/20 px-2 max-sm:min-h-11" aria-label="Investigate in another app">
                <ChevronDown aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {rest.map((t) => <DropdownMenuItem key={t.app} onSelect={() => open(t)}>Investigate in {t.app}</DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {note && <span className="text-xs text-muted-foreground" role="status">{note}</span>}
    </div>
  );
}
