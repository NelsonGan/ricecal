import {
  APP_REVIEWS,
  type AppReview,
  REVIEW_SOCIAL_PROOF,
  REVIEW_STORES,
} from "@/components/home/reviews-data";
import { PLAY_STORE_URL } from "@/lib/site";

const STAR = "M12 1.8 15.1 8.2 22.1 9.2 17 14.1 18.2 21.1 12 17.8 5.8 21.1 7 14.1 1.9 9.2 8.9 8.2Z";

function Stars({ rating }: { rating: number }) {
  return (
    <span
      aria-label={`${rating} out of 5 stars`}
      className="flex gap-0.5"
      role="img"
    >
      {[0, 1, 2, 3, 4].map((index) => {
        const filled = Math.min(1, Math.max(0, rating - index));
        return (
          <svg aria-hidden="true" className="h-[14px] w-[14px]" key={index} viewBox="0 0 24 24">
            <path d={STAR} fill="currentColor" opacity={0.2} />
            <path
              d={STAR}
              fill="currentColor"
              style={{ clipPath: `inset(0 ${(1 - filled) * 100}% 0 0)` }}
            />
          </svg>
        );
      })}
    </span>
  );
}

const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function Review({ review }: { review: AppReview }) {
  const store =
    review.store === "appStore"
      ? {
          label: `App Store, ${REVIEW_STORES[review.country].name}`,
          url: REVIEW_STORES[review.country].url,
        }
      : { label: "Google Play", url: PLAY_STORE_URL };

  return (
    <li className="w-[300px] shrink-0 snap-start border-t border-rule pt-5 sm:w-auto">
      <figure>
        <Stars rating={review.rating} />
        {review.store === "appStore" ? <h3 className="mt-3">{review.title}</h3> : null}
        <blockquote
          cite={store.url}
          className={`max-w-[34em] text-pretty ${review.store === "appStore" ? "mt-1" : "mt-3"}`}
        >
          {review.body}
        </blockquote>
        <figcaption className="mt-3 text-[15px] leading-snug text-soft">
          <span className="break-words">{review.author}</span>
          <br />
          <a aria-label={`View reviews on ${store.label}`} className="link" href={store.url}>
            {store.label}
          </a>
          ,{" "}
          <time dateTime={review.date}>
            {DATE_FORMAT.format(new Date(`${review.date}T00:00:00Z`))}
          </time>
        </figcaption>
      </figure>
    </li>
  );
}

const USERS = new Intl.NumberFormat("en", {
  maximumFractionDigits: 0,
  notation: "compact",
}).format(REVIEW_SOCIAL_PROOF.users);

/** Store reviews, in the reviewers' own words. A row to swipe on a phone. */
export function Reviews() {
  return (
    <section className="section" id="reviews">
      <div className="wrap grid grid-cols-[minmax(0,1fr)] gap-x-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="self-start lg:sticky lg:top-28">
          <h2 className="max-w-[9em]">What people say about RiceCal</h2>
          <p className="mt-5 flex items-center gap-3">
            <b className="text-[31px] leading-none font-[500] tracking-[-0.03em]">
              {REVIEW_SOCIAL_PROOF.rating.toFixed(1)}
            </b>
            <Stars rating={REVIEW_SOCIAL_PROOF.rating} />
            <span className="text-soft">{USERS} users</span>
          </p>
        </div>

        <ul className="mt-9 flex snap-x scroll-px-5 gap-8 overflow-x-auto pb-2 [scrollbar-width:none] max-sm:-mx-5 max-sm:px-5 sm:grid sm:grid-cols-2 sm:gap-x-12 sm:gap-y-11 lg:mt-2">
          {APP_REVIEWS.map((review) => (
            <Review key={review.id} review={review} />
          ))}
        </ul>
      </div>
    </section>
  );
}
