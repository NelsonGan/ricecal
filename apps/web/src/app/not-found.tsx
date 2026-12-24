import type { Metadata } from "next";
import Link from "next/link";

import { DishPhoto } from "@/components/dish-photo";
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
      <main className="flex flex-1 items-center">
        <div className="wrap grid items-center gap-x-14 gap-y-4 pt-6 pb-24 md:grid-cols-2 md:py-16">
          {/* Not `priority`: this page is sent along with every other one, and
              each of them would fetch the plate. */}
          <DishPhoto
            className="h-auto w-full max-w-[300px] md:order-1 md:max-w-[480px]"
            food="empty-plate"
            sizes="480px"
          />
          <div>
            <h1>Page not found</h1>
            <p className="lede">The page you asked for is not here.</p>
            <Link className="btn mt-8" href="/">
              Back to RiceCal
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
