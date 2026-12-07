"use client";

import { Dialog as D } from "radix-ui";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PlanCards } from "./plan-cards";

/** One obvious upgrade button; the plans above the current one open in a large dialog. */
export function UpgradeDialog({ label, currentName, footnote, defaultOpen, ...cards }: {
  label: string; currentName: string; footnote?: string | null; defaultOpen?: boolean;
} & React.ComponentProps<typeof PlanCards>) {
  return (
    <D.Root defaultOpen={defaultOpen}>
      <D.Trigger asChild>
        <Button>{label}</Button>
      </D.Trigger>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm" />
        <D.Content className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-[1000px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border bg-surface shadow-2xl outline-none">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-48 bg-[radial-gradient(60%_100%_at_50%_0%,color-mix(in_oklab,var(--signal)_12%,transparent),transparent_70%)]" aria-hidden />
          <D.Close className="absolute right-4 top-4 z-10 flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground" aria-label="Close">
            <X className="size-4" aria-hidden />
          </D.Close>
          <div className="relative p-6 sm:p-8">
            <PlanCards {...cards} header={
              <div className="grid gap-1.5 pr-10">
                <D.Title className="text-[26px] font-medium leading-tight tracking-[-0.03em]">Upgrade your plan</D.Title>
                <D.Description className="text-[14px] text-muted-foreground">You&apos;re on {currentName}.{cards.mode === "change" ? " You pay only the difference for the rest of this billing period." : ""}</D.Description>
              </div>
            } />
          </div>
          {footnote && <p className="relative border-t px-6 py-4 text-[12px] text-muted-foreground sm:px-8">{footnote}</p>}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
