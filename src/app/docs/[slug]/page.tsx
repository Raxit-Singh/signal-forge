import type { Metadata } from "next";
import { PageJsonLd } from "@/components/json-ld";
import { notFound } from "next/navigation";
import { DOCS, docBySlug } from "@/content/docs";
import { DocPage } from "../doc-page";

export function generateStaticParams() {
  return DOCS.filter((d) => d.slug).map((d) => ({ slug: d.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const d = docBySlug((await params).slug);
  return d ? { title: { absolute: `${d.title} · Heardex docs` }, description: DESCRIPTIONS[d.slug] ?? d.description, alternates: { canonical: `/docs/${d.slug}` } } : {};
}

export default async function DocsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const d = slug ? docBySlug(slug) : undefined;
  if (!d) notFound();
  return (
    <>
      <PageJsonLd kind="doc" path={`/docs/${d.slug}`} name={d.title} description={DESCRIPTIONS[d.slug] ?? d.description}
        crumbs={[{ name: "Docs", path: "/docs" }, { name: d.title, path: `/docs/${d.slug}` }]} />
      <DocPage doc={d} />
    </>
  );
}

// Longer search descriptions where the page's own one-liner is too short to describe it.
const DESCRIPTIONS: Record<string, string> = {
  analytics: "How buzz analytics work in Heardex: volume and platform charts, how spikes are detected and what's in the weekly report.",
  issues: "How Heardex classifies mentions, groups them into issues and ranks them by reach, trend and recurrence.",
  billing: "Heardex prices, monthly and yearly billing, changing plan, failed payments, cancelling and refunds.",
};
