import type { Metadata } from "next";
import Link from "next/link";

import { Footer, Header } from "@/components/site-chrome";

/**
 * A 404 that says so in its title. Without one it inherits the root layout's
 * and introduces itself to Google as the home page — two URLs with one title
 * and one body, which is the shape of a soft 404.
 *
 * No `robots`: Next already writes `noindex` onto every 404 it renders. No
 * canonical either, since this body answers at whatever URL was asked for and
 * none of them is worth nominating.
 */
export const metadata: Metadata = {
  description: "The page you asked for is not here.",
  title: { absolute: "Page not found · RiceCal" },
};

export default function NotFound() {
  return (
    <>
      <Header />
      <main className="wrap flex-1 pt-16 pb-28 md:pt-28 md:pb-44">
        <h1>Page not found</h1>
        <p className="mt-4 text-[19px] text-soft md:text-[21px]">
          The page you asked for is not here.
        </p>
        <Link className="btn mt-8" href="/">
          Back to RiceCal
        </Link>
      </main>
      <Footer />
    </>
  );
}
