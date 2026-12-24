import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Footer, Header } from "@/components/site-chrome";

const SHARE_SLUG = /^[a-f0-9]{32}$/;

export const metadata: Metadata = {
  description: "Open a food someone shared with you in RiceCal.",
  referrer: "no-referrer",
  robots: { follow: false, index: false },
  title: "Open a shared food",
};

export default async function SharedFoodPage({
  params,
}: PageProps<"/r/[slug]">) {
  const { slug } = await params;
  if (!SHARE_SLUG.test(slug)) notFound();

  const appUrl = `ricecal:///recipe/${encodeURIComponent(slug)}`;

  return (
    <>
      <Header />
      <main className="flex-1">
        <div className="wrap pt-16 pb-28 md:pt-28 md:pb-44">
          <h1 className="max-w-[12em]">Someone shared a food with you</h1>
          <p className="lede">
            Open RiceCal to see the food, its ingredients and one serving.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <a className="btn" href={appUrl}>
              Open in RiceCal
            </a>
            {/* `/download` is a redirect-only route handler, so it needs a
                document navigation rather than an RSC prefetch. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a className="btn btn-line" href="/download">
              Get RiceCal
            </a>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
