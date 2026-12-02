import { redirect } from "next/navigation";

// Heardex Intelligence has no settings of its own: AI classification is part of every plan and runs on its own.
// Its monthly allowance is shown with the plan, so old links land there.
export default function AiSettings() {
  redirect("/settings/billing");
}
