import type { Metadata } from "next";
import { createPublicClient } from "@/lib/supabase/public";
import { planForSale, type PlanRow } from "@/lib/domain/plans";
import { Landing } from "@/components/landing/landing";
import { FAQ_TEXT } from "@/components/landing/faq";
import { INDEXED, SOCIAL_LINKS } from "@/lib/marketing";
import { homeStructuredData, jsonLdScript } from "@/lib/structured-data";
import { publicEnv } from "@/lib/env";

// Search title (about 50 characters, so Google shows it whole) leads with what people search for; the
// description stays under 155 characters.
const TITLE = "Heardex | Social Listening Software for Product Teams";
const DESCRIPTION = "Track product mentions across social platforms, forums and the web. Heardex turns feedback into ranked issues.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  robots: INDEXED,
  alternates: { canonical: "/" },
  openGraph: { type: "website", url: "/", siteName: "Heardex", title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", site: "@heardexhq", title: TITLE, description: DESCRIPTION },
};

// Built once and served from the cache; rebuilt at most hourly so price changes show up. Who is visiting is
// worked out in the browser (src/components/marketing/signed-in.tsx), not here.
export const revalidate = 3600;

export default async function Home() {
  // The public plans, as the billing page lists them; if they can't be read the page simply has no pricing.
  const { data: rows } = await createPublicClient().from("plans").select("*").eq("is_public", true).order("sort_order");
  const plans = (rows ?? []).map((r) => planForSale(r as PlanRow)).filter((p) => !p.retired);
  const ld = homeStructuredData(publicEnv.NEXT_PUBLIC_SITE_URL.replace(/\/$/, ""), {
    plans,
    sameAs: SOCIAL_LINKS.map((l) => l.href),
    description: DESCRIPTION,
  });
  // The same questions and answers visitors read in the FAQ section, so the two never drift apart.
  const faq = {
    "@context": "https://schema.org", "@type": "FAQPage",
    mainEntity: FAQ_TEXT.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(faq) }} />
      {/* For search engines and AI models: what Heardex is and who runs it. A data block, so the CSP doesn't apply. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(ld) }} />
      <Landing plans={plans} />
    </>
  );
}
