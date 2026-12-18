import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ListingScreen, type ListingShot } from "./screens";

// Screens for directory listings that the Docs don't have, drawn from sample data so scripts/listing-shots.mjs can
// photograph them. Never served in production.
export const metadata: Metadata = { title: "Listing screenshot", robots: { index: false } };

export default async function ListingShotPage({ params }: { params: Promise<{ shot: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { shot } = await params;
  if (shot !== "issues" && shot !== "competitors") notFound();
  return <div style={{ background: "#08080a", width: "max-content" }}><ListingScreen shot={shot as ListingShot} /></div>;
}
