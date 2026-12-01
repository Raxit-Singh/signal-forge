"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Input } from "@/components/ui/primitives";
import { FormMessage, SubmitButton } from "@/components/ui/form";
import { idle } from "@/lib/action-state";
import { saveAliasesAction } from "@/app/actions/product";
import { isAmbiguousCustomTerm, isBrandTerm, type AliasKind } from "@/lib/domain/aliases";
import { overAllowanceReason as overReason, type KeywordAllowance } from "@/lib/domain/keyword-allowance";
import { cn } from "@/lib/utils";

export interface EditableAlias {
  term: string;
  kind: AliasKind;
  isAmbiguous: boolean;
  contextTerms: string[];
  negativeTerms: string[];
  enabled: boolean;
  source: "suggested" | "user";
  reason?: string;
}

function parseTerms(s: string) {
  return s.split(",").map((t) => t.trim()).filter((t) => t.length >= 2).slice(0, 20);
}

const joinTerms = (list: string[]) => list.join(", ");

export function KeywordEditor({
  productId, initial, mode, allowance, productName, contextSuggestions = [],
}: {
  productId: string; initial: EditableAlias[]; mode: "onboarding" | "settings"; allowance?: KeywordAllowance; productName?: string;
  /** One-click context words (the website's domain, words from the description). */
  contextSuggestions?: string[];
}) {
  const [aliases, setAliases] = useState<EditableAlias[]>(initial);
  // What the user typed in each keyword's two word boxes (kept as typed, so commas and spaces don't jump).
  const [typed, setTyped] = useState<Record<string, { context: string; skip: string }>>(() =>
    Object.fromEntries(initial.map((a) => [a.term, { context: joinTerms(a.contextTerms), skip: joinTerms(a.negativeTerms) }])));
  const [draft, setDraft] = useState("");
  // Why the last Add did nothing, or what to do next, said under the box.
  const [addNote, setAddNote] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [savedPayload, setSavedPayload] = useState(() => JSON.stringify(initial.map(({ reason: _r, ...a }) => a)));
  const submitted = useRef(savedPayload);
  const [state, action] = useActionState(saveAliasesAction, idle);
  const addId = useId();

  const update = (i: number, patch: Partial<EditableAlias>) =>
    setAliases((list) => list.map((a, j) => (j === i ? { ...a, ...patch } : a)));

  /** Context words changed: a keyword waiting for its first one switches on when it arrives, and off when none are left. */
  const setContext = (i: number, text: string) => {
    const a = aliases[i]!;
    const terms = parseTerms(text);
    setTyped((t) => ({ ...t, [a.term]: { context: text, skip: t[a.term]?.skip ?? "" } }));
    update(i, { contextTerms: terms, enabled: terms.length === 0 ? false : a.enabled || a.contextTerms.length === 0 });
  };

  const add = () => {
    const term = draft.trim();
    if (term.length < 2) {
      setAddNote({ tone: "error", text: "Type at least 2 letters." });
      return;
    }
    if (aliases.some((a) => a.term.toLowerCase() === term.toLowerCase())) {
      setAddNote({ tone: "error", text: `“${term}” is already in the list.` });
      return;
    }
    const amb = isAmbiguousCustomTerm(term);
    const full = Boolean(allowance) && aliases.filter((a) => a.enabled).length >= allowance!.available;
    setAliases((l) => [
      ...l,
      {
        term, kind: "custom", isAmbiguous: amb, contextTerms: [], negativeTerms: [], enabled: !amb && !full, source: "user",
        reason: !amb && full ? overReason(allowance!) : undefined,
      },
    ]);
    setTyped((t) => ({ ...t, [term]: { context: "", skip: "" } }));
    setDraft("");
    setAddNote(
      amb ? { tone: "info", text: `Added “${term}”. It has other meanings, so add a word it appears with, then save.` }
        : full ? { tone: "info", text: `Added “${term}”, switched off: ${overReason(allowance!)}` }
          : { tone: "info", text: `Added “${term}”. Press ${mode === "onboarding" ? "Save and continue" : "Save keywords"} to start listening.` },
    );
  };

  const payload = JSON.stringify(
    aliases.map(({ reason: _reason, ...a }) => a),
  );
  const enabledCount = aliases.filter((a) => a.enabled).length;
  const unsaved = payload !== savedPayload;
  // A successful save makes what was sent the new saved state.
  useEffect(() => {
    if (state.status === "success") setSavedPayload(submitted.current);
  }, [state]);
  const atLimit = Boolean(allowance) && enabledCount >= allowance!.available;
  const overLimit = Boolean(allowance) && enabledCount > allowance!.available;
  // One keyword for this product and it's the product name (always on): adding others could never switch them on.
  const hasBrand = productName !== undefined && aliases.some((a) => isBrandTerm(a.term, productName));
  const onlyBrand = Boolean(allowance) && allowance!.available <= 1 && hasBrand && aliases.every((a) => isBrandTerm(a.term, productName!) || !a.enabled);
  const waiting = aliases.find((a) => a.isAmbiguous && a.contextTerms.length === 0 && (!onlyBrand || isBrandTerm(a.term, productName!)));
  // Why Save is greyed out, said next to it.
  const blocked = overLimit ? null
    : enabledCount === 0
      ? waiting ? `Add a word for “${waiting.term}” to save.` : "Switch on a keyword to save."
      : null;

  return (
    <form action={action} onSubmit={() => { submitted.current = payload; }} className="grid gap-4">
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="mode" value={mode} />
      <input type="hidden" name="aliases" value={payload} />
      <FormMessage state={state} />

      <ul className="grid gap-2" aria-label="Keywords">
        {aliases.length === 0 && (
          <li className="rounded-2xl border border-dashed p-5 text-center text-[13px] text-muted-foreground">No keywords yet. Add at least one below.</li>
        )}
        {aliases.map((a, i) => {
          const needsContext = a.isAmbiguous && a.contextTerms.length === 0;
          // The product name is always monitored: it can't be removed or switched off (only given context words).
          const brand = productName !== undefined && isBrandTerm(a.term, productName);
          // On a one-keyword plan only the product name can be on; the rest stay saved (off) but aren't shown.
          if (onlyBrand && !brand) return null;
          const words = typed[a.term] ?? { context: joinTerms(a.contextTerms), skip: joinTerms(a.negativeTerms) };
          const offered = contextSuggestions.filter((w) => w.toLowerCase() !== a.term.toLowerCase() && !a.contextTerms.some((c) => c.toLowerCase() === w.toLowerCase()));
          return (
            <li key={a.term} className={cn("grid gap-3 rounded-2xl border p-3.5 transition-colors",
              a.enabled ? "border-foreground/[0.12] bg-foreground/[0.04]" : "border-foreground/[0.06] bg-transparent")}>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex min-w-0 items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--primary)]"
                    checked={a.enabled}
                    disabled={needsContext || (!a.enabled && atLimit) || (brand && a.enabled)}
                    title={needsContext ? "Add a word below first" : !a.enabled && atLimit && allowance ? overReason(allowance) : brand ? "Your product name is always on" : undefined}
                    onChange={(e) => update(i, { enabled: e.target.checked })}
                    aria-label={`Listen for ${a.term}`}
                  />
                  <span className={cn("truncate text-[14px] font-medium", !a.enabled && "font-normal text-muted-foreground")}>{a.term}</span>
                </label>
                {brand && !needsContext && <Badge tone="info">Always on</Badge>}
                {needsContext && <Badge tone="warning">Add a word</Badge>}
                <div className="ml-auto flex items-center gap-1">
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground"
                    title="Tick if this word also means something else, like “notion” or “abc”.">
                    <input
                      type="checkbox"
                      className="size-3.5 accent-[var(--primary)]"
                      checked={a.isAmbiguous}
                      onChange={(e) =>
                        update(i, {
                          isAmbiguous: e.target.checked,
                          // The product name is on whenever it can be.
                          enabled: e.target.checked && a.contextTerms.length === 0 ? false : brand ? true : a.enabled,
                        })
                      }
                    />
                    Has other meanings
                  </label>
                  {/* The product name can't be removed, so it gets no remove button at all. */}
                  {!brand && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${a.term}`}
                      onClick={() => setAliases((l) => l.filter((_, j) => j !== i))}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
              </div>
              {!a.isAmbiguous && !a.enabled && a.reason && <p className="text-xs text-muted-foreground">{a.reason}</p>}
              {a.isAmbiguous && (
                <div className={cn("grid gap-3 rounded-xl p-3", needsContext ? "bg-warning/[0.07] ring-1 ring-warning/25" : "bg-foreground/[0.03]")}>
                  <label className="grid gap-1.5 text-xs">
                    <span className="text-[13px] font-medium text-foreground">Only posts that also mention</span>
                    <Input
                      value={words.context}
                      placeholder={contextSuggestions[0] ? `e.g. ${contextSuggestions.slice(0, 3).join(", ")}` : "e.g. yourproduct.com, app, the thing it does"}
                      aria-invalid={needsContext || undefined}
                      // Committed on every keystroke (not blur) so the switch above is never stale.
                      onChange={(e) => setContext(i, e.target.value)}
                    />
                  </label>
                  {offered.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {offered.map((w) => (
                        <button key={w} type="button"
                          onClick={() => setContext(i, [...a.contextTerms, w].join(", "))}
                          className="press flex h-7 items-center gap-1 rounded-full border border-foreground/[0.12] px-2.5 text-foreground transition-colors hover:bg-foreground/[0.06]">
                          <Plus className="size-3" aria-hidden />{w}
                        </button>
                      ))}
                    </div>
                  )}
                  <details className="text-xs" open={a.negativeTerms.length > 0}>
                    <summary className="w-fit cursor-pointer text-muted-foreground hover:text-foreground">Words to skip</summary>
                    <Input
                      className="mt-1.5"
                      aria-label={`Skip posts about ${a.term} that mention`}
                      value={words.skip}
                      placeholder="e.g. ABC News, television"
                      onChange={(e) => {
                        setTyped((t) => ({ ...t, [a.term]: { context: t[a.term]?.context ?? words.context, skip: e.target.value } }));
                        update(i, { negativeTerms: parseTerms(e.target.value) });
                      }}
                    />
                  </details>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {onlyBrand ? (
        <p className="text-[13px] text-muted-foreground">
          Your plan includes one keyword.{" "}
          <a href="/settings/billing" className="font-medium text-foreground underline underline-offset-2">Upgrade to add more</a>
        </p>
      ) : (
      <div className="grid gap-1.5">
        <div className="flex gap-2">
          <label htmlFor={addId} className="sr-only">Add a keyword</label>
          <Input
            id={addId}
            value={draft}
            maxLength={100}
            placeholder="Add a keyword"
            onChange={(e) => { setDraft(e.target.value); setAddNote(null); }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
          />
          <Button type="button" variant="secondary" onClick={add}>
            <Plus /> Add
          </Button>
        </div>
        {addNote && (
          <p className={cn("text-xs", addNote.tone === "error" ? "text-negative" : "text-muted-foreground")} role={addNote.tone === "error" ? "alert" : "status"}>
            {addNote.text}
          </p>
        )}
      </div>
      )}

      {overLimit && allowance && (
        <p className="text-xs text-negative" role="alert">
          Your plan allows {allowance.available}. Switch some off to save.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-foreground/[0.06] pt-4">
        <div className="flex items-center gap-3">
          {allowance && allowance.available > 0 && (
            <span className="flex gap-1" aria-hidden>
              {Array.from({ length: Math.min(allowance.available, 10) }, (_, k) => (
                <span key={k} className={cn("h-1.5 w-5 rounded-full", k < enabledCount ? "bg-foreground" : "bg-foreground/[0.12]")} />
              ))}
            </span>
          )}
          <p className="text-xs text-muted-foreground tabular">
            {allowance ? `${enabledCount} of ${allowance.available} keywords` : `${enabledCount} keywords on`}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          {blocked ? <span className="text-xs text-warning" role="status">{blocked}</span>
            : unsaved && mode === "settings" && <span className="text-xs text-warning" role="status">Not saved yet</span>}
          <SubmitButton disabled={enabledCount === 0 || overLimit} pendingLabel="Saving…">
            {mode === "onboarding" ? "Save and continue" : "Save keywords"}
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}
