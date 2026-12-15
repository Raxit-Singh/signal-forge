import type { Metadata } from "next";
import { SubmitButton } from "@/components/ui/form";
import { PlatformMark } from "@/components/brand-logo";
import { advanceOnboardingAction } from "@/app/actions/product";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveEnablement } from "@/lib/sources/query-groups";
import { connectedSources } from "@/lib/server/collection/connections";
import { getAdapters, paidCollectionEnabled } from "@/lib/server/collection/sources";
import { StepHeader } from "../../steps";
import { loadOnboardingProduct, showsPlanStep } from "../load";

export const metadata: Metadata = { title: "Platforms" };

export default async function SourcesStep({ params }: { params: Promise<{ productId: string }> }) {
  const { productId } = await params;
  const product = await loadOnboardingProduct(productId);
  const plan = await showsPlanStep(product.workspace_id, product.id);
  // Only what will really be searched for this product on its plan (not, say, app reviews without a store link).
  const admin = createAdminClient();
  const [{ data: row }, { data: ctx }, connected] = await Promise.all([
    admin.from("products").select("website_url, app_store_url, play_store_url").eq("id", product.id).single(),
    admin.rpc("svc_schedule_context", { p_product_id: product.id, p_platform: "reddit" }),
    connectedSources(admin, product.id, product.workspace_id),
  ]);
  const adapters = getAdapters();
  const allowance = Number((ctx as { paid_allowance_usd?: number } | null)?.paid_allowance_usd ?? 0);
  const sources = resolveEnablement(adapters, row ?? { website_url: product.website_url, app_store_url: null, play_store_url: null }, new Map(), allowance, paidCollectionEnabled(), connected)
    .filter((s) => s.enabled).map((s) => ({ id: s.id, name: adapters[s.id].name }));
  return (
    <>
      <StepHeader step={4} plan={plan} title="Where we listen"
        description={<>Heardex checks these {sources.length} platforms for {product.name}. Nothing to configure.</>} />
      <div className="grid gap-6">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Platforms">
          {sources.map((s, i) => (
            <li key={s.id} className="panel lift rise flex items-center gap-2.5 rounded-xl p-3 text-[13px] font-medium leading-tight sm:gap-3 sm:p-3.5 sm:text-[14px]"
              style={{ ["--d" as string]: `${120 + Math.min(i, 12) * 35}ms` }}>
              <PlatformMark source={s.id} size={34} />
              <span className="line-clamp-2 min-w-0 break-words">{s.name.replace(/ \/ Stack Exchange$/, "")}</span>
              <span className="breathe ml-auto hidden size-1.5 shrink-0 rounded-full bg-positive sm:block" title="Checked automatically" aria-hidden />
            </li>
          ))}
        </ul>
        <form action={advanceOnboardingAction} className="flex justify-end">
          <input type="hidden" name="productId" value={product.id} />
          <input type="hidden" name="step" value="5" />
          <SubmitButton>Continue</SubmitButton>
        </form>
      </div>
    </>
  );
}
