import { redirect } from "next/navigation";

// Heardex Intelligence has no settings of its own: AI classification is part of every plan and runs on its own.
// Old links land on the plan page.
export default function AiSettings() {
  redirect("/settings/billing");
}
