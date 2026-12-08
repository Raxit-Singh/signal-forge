import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getActiveWorkspace, getProducts, getWorkspacePlan, hasRole } from "@/lib/server/session";
import { checkProductLimit } from "@/lib/domain/plans";
import { Card, CardContent } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { StepHeader } from "../steps";
import { showsPlanStep } from "../[productId]/load";
import { ProductForm } from "@/components/product-form";

export const metadata: Metadata = { title: "Add your product" };

export default async function AddProductPage() {
  const workspace = await getActiveWorkspace();
  if (!workspace) redirect("/onboarding");

  const [products, { plan, activeProducts }] = await Promise.all([getProducts(workspace.id), getWorkspacePlan(workspace.id)]);
  // One plan per account: products in the owner's other workspaces count too.
  const limit = checkProductLimit(plan, activeProducts ?? products.length);
  const canManage = hasRole(workspace.role, "admin");
  const planStep = await showsPlanStep(workspace.id);

  return (
    <>
      <StepHeader
        step={1}
        plan={planStep}
        title="Add your product"
        description="Only the name is required."
      />
      {!canManage ? (
        <Card><CardContent>Only workspace admins can add products. Ask an owner or admin to add it.</CardContent></Card>
      ) : !limit.allowed ? (
        <Card>
          <CardContent className="grid gap-3">
            <p>{limit.message}</p>
            <div className="flex gap-2">
              <Button asChild variant="secondary"><Link href="/settings/products">Manage products</Link></Button>
              <Button asChild><Link href="/settings/billing">See plans</Link></Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent>
            <ProductForm mode="create" />
          </CardContent>
        </Card>
      )}
    </>
  );
}
