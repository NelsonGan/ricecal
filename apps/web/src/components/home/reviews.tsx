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
      className="inline-flex gap-0.5"
      role="img"
    >
      {[0, 1, 2, 3, 4].map((index) => {
        const filled = Math.min(1, Math.max(0, rating - index));
        return (
          <svg aria-hidden="true" className="h-[15px] w-[15px]" key={index} viewBox="0 0 24 24">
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

/** The first is set large and the last wide, so the eight are not one grid. */
const SIZES: Record<string, { box: string; text: string }> = {
  first: {
    box: "w-[330px] sm:col-span-2 xl:row-span-2",
    text: "text-[24px] leading-[1.25] font-[560] tracking-[-0.015em] md:text-[36px] md:leading-[1.16] md:tracking-[-0.025em]",
  },
  last: {
    box: "w-[290px] sm:max-xl:col-span-1 xl:col-span-2",
    text: "text-[17px] xl:text-[25px] xl:leading-[1.22] xl:font-[560] xl:tracking-[-0.015em]",
  },
  rest: { box: "w-[290px]", text: "text-[17px]" },
};

function Review({ review, size }: { review: AppReview; size: keyof typeof SIZES }) {
  const store =
    review.store === "appStore"
      ? {
          label: `App Store, ${REVIEW_STORES[review.country].name}`,
          url: REVIEW_STORES[review.country].url,
        }
      : { label: "Google Play", url: PLAY_STORE_URL };

  return (
    <li className={`shrink-0 sm:w-auto ${SIZES[size].box}`}>
      <figure>
        <span className="text-soft">
          <Stars rating={review.rating} />
        </span>
        {review.store === "appStore" ? <h3 className="mt-2">{review.title}</h3> : null}
        <blockquote cite={store.url} className={`mt-2 ${SIZES[size].text}`}>
          {review.body}
        </blockquote>
        <figcaption className="mt-3 text-[16px] text-soft">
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
      <div className="wrap">
        <div className="flex flex-col gap-x-14 gap-y-6 md:flex-row md:items-end md:justify-between">
          <h2 className="max-w-[11em]">What people say about RiceCal</h2>
          <p className="flex items-end gap-4 text-[19px] leading-snug text-soft">
            <b className="text-[92px] leading-[0.74] font-[700] tracking-[-0.035em] text-fore md:text-[136px]">
              {REVIEW_SOCIAL_PROOF.rating.toFixed(1)}
            </b>
            <span>
              <span className="block text-fore">
                <Stars rating={REVIEW_SOCIAL_PROOF.rating} />
              </span>
              {USERS} users
            </span>
          </p>
        </div>
      </div>

      <ul className="wrap mt-8 flex gap-9 overflow-x-auto [scrollbar-width:none] sm:grid sm:grid-cols-2 sm:gap-x-12 sm:gap-y-12 md:mt-16 xl:grid-cols-4">
        {APP_REVIEWS.map((review, index) => (
          <Review
            key={review.id}
            review={review}
            size={index === 0 ? "first" : index === APP_REVIEWS.length - 1 ? "last" : "rest"}
          />
        ))}
      </ul>
    </section>
  );
}
