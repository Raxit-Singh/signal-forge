"use client";

import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlays";
import { Button } from "@/components/ui/button";
import { PlanCards } from "./plan-cards";

/** One obvious upgrade button; the plans above the current one open in a dialog. */
export function UpgradeDialog({ label, defaultOpen, ...cards }: { label: string; defaultOpen?: boolean } & React.ComponentProps<typeof PlanCards>) {
  return (
    <Dialog defaultOpen={defaultOpen}>
      <DialogTrigger asChild>
        <Button>{label}</Button>
      </DialogTrigger>
      <DialogContent title="Upgrade your plan" className="max-h-[calc(100dvh-2rem)] max-w-4xl overflow-y-auto">
        <PlanCards {...cards} />
      </DialogContent>
    </Dialog>
  );
}
