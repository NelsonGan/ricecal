"use client";

import Link from "next/link";
import { type CSSProperties, useRef, useState } from "react";

import { DishPhoto } from "@/components/dish-photo";
import type { CatalogueFood } from "@/lib/catalogue";
import { namesIn, printed } from "@/lib/dish";
import { pictureFor, scaleOf } from "@/lib/plates";

/** Where the answers to a search stand: the best in front, the rest beside it. */
const ANSWERS = [0, 1, -1, 2, -2];

/** As far as a dish is seen either side of the front: on a phone, and at all. */
const BESIDE = 1;
const SHOWN = 2;

/** Any longer than this, in letters, and a name takes two lines. */
export const LONG = 25;

/** A drag shorter than this is a press with an unsteady hand. */
const SLOP = 6;

/** How long a table let go of at speed keeps going, in ms. */
const GLIDE = 160;

/** What is known of the pointer that has hold of the table. */
type Hand = {
  from: number;
  moved: boolean;
  pitch: number;
  speed: number;
  time: number;
  turned: number;
  x: number;
};

const IMAGE_SIZES = "(width < 768px) 36vw, (width < 1024px) 24vw, 17vw";

/**
 * The dishes on the table at the top of the home page, each with what it costs.
 *
 * It turns the way a lazy Susan does: by hand, by moving the focus along it, or
 * on a phone by pressing the next dish. Each dish is a link to its own page.
 * Where one stands is worked out in CSS (`.susan` in `globals.css`) from `--at`
 * and `--turn`, both counted in dishes.
 */
export function RoundTable({
  answers,
  foods,
  lit,
  onFollow,
  opensOn = 0,
}: {
  /** These answer a search: five at most, listed under the box as well. */
  answers?: boolean;
  foods: CatalogueFood[];
  /** The one being pointed at in that list. */
  lit?: number | null;
  onFollow: (slug: string, rank: number, results: number) => void;
  /** Which dish is in front to begin with. */
  opensOn?: number;
}) {
  const [turned, setTurned] = useState(opensOn);
  const [held, setHeld] = useState(false);
  /** Until somebody touches it, only what can be seen is there to be fetched. */
  const [idle, setIdle] = useState(true);
  const hand = useRef<Hand | null>(null);
  /** A press that ends a drag is not a press on the dish under it. */
  const dragged = useRef(false);

  const names = namesIn(foods);
  const front = Math.round(turned);

  /*
   * There are fewer dishes than fit all the way round, or more, so one that has
   * gone round the back comes out on the other side. It is moved there while
   * nobody can see it.
   */
  const placeOf = (index: number) =>
    answers
      ? ANSWERS[index]
      : index + foods.length * Math.round((front - index) / foods.length);

  return (
    <ul
      // The list under the box says the same, and is the one that is read out.
      aria-hidden={answers || undefined}
      aria-label="Dishes and their calories"
      className="susan"
      data-held={held || undefined}
      data-idle={idle || undefined}
      onClickCapture={(event) => {
        if (!dragged.current) return;
        dragged.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
      onPointerCancel={() => {
        hand.current = null;
        setHeld(false);
        setTurned(front);
      }}
      onFocus={() => setIdle(false)}
      onPointerDown={(event) => {
        dragged.current = false;
        setIdle(false);
        if (answers || !event.isPrimary || event.button !== 0) return;
        hand.current = {
          from: turned,
          moved: false,
          pitch: Number.parseFloat(
            getComputedStyle(event.currentTarget).getPropertyValue("--pitch"),
          ),
          speed: 0,
          time: event.timeStamp,
          turned,
          x: event.clientX,
        };
      }}
      onPointerMove={(event) => {
        const now = hand.current;
        if (!now?.pitch) return;
        // Let go of outside the window.
        if (!event.buttons) {
          hand.current = null;
          return;
        }

        const gone = event.clientX - now.x;
        if (!now.moved) {
          if (Math.abs(gone) < SLOP) return;
          now.moved = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          setHeld(true);
        }

        const next = now.from - gone / now.pitch;
        const elapsed = Math.max(1, event.timeStamp - now.time);
        now.speed = (next - now.turned) / elapsed;
        now.time = event.timeStamp;
        now.turned = next;
        setTurned(next);
      }}
      onPointerUp={() => {
        const now = hand.current;
        hand.current = null;
        if (!now?.moved) return;
        dragged.current = true;
        setHeld(false);
        setTurned(Math.round(now.turned + now.speed * GLIDE));
      }}
      style={{ "--turn": -turned } as CSSProperties}
    >
      {foods.map((food, index) => {
        const at = placeOf(index);
        const inFront = at === front;
        const aside = Math.abs(at - front) > BESIDE;
        // The words under an answer do not move to make room while somebody
        // types, so where its name is long the calories share its last line.
        const runsOn = answers && names[index].length > LONG;

        return (
          <li
            data-aside={aside || undefined}
            data-back={Math.abs(at - front) > SHOWN || undefined}
            data-front={inFront || undefined}
            data-lit={lit === index || undefined}
            key={food.slug}
            style={{ "--at": at, "--size": scaleOf(pictureFor(food)) } as CSSProperties}
          >
            <Link
              draggable={false}
              href={`/food/${food.slug}`}
              onClick={(event) => {
                // On a phone or a tablet the ones to the side are small, with no
                // name under them: a press brings one round to be read.
                if (!inFront && window.matchMedia("(width < 1024px)").matches) {
                  event.preventDefault();
                  setTurned(at);
                  return;
                }
                onFollow(food.slug, index, foods.length);
              }}
              onFocus={(event) => {
                if (event.currentTarget.matches(":focus-visible")) setTurned(at);
              }}
              // Eleven dishes are a lot of pages to fetch for a reader who has
              // not chosen one.
              prefetch={false}
              tabIndex={answers ? -1 : undefined}
            >
              <DishPhoto food={food} priority={index === opensOn} sizes={IMAGE_SIZES} />
              <span
                className={`susan-name ${runsOn ? `text-balance ${aside ? "line-clamp-3" : "line-clamp-2"}` : "block"}`}
              >
                <b className={`font-[550] ${runsOn ? "" : "line-clamp-2 text-balance"}`}>
                  {names[index]}
                </b>{" "}
                <span className={`text-soft tabular-nums ${runsOn ? "whitespace-nowrap" : "block"}`}>
                  {printed(food.kcal)} kcal
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** What is on the table when the catalogue has no such dish. */
export function EmptyTable() {
  return (
    <ul aria-hidden className="susan">
      <li data-front style={{ "--at": 0, "--size": 1 } as CSSProperties}>
        <DishPhoto food="empty-plate" sizes={IMAGE_SIZES} />
      </li>
    </ul>
  );
}
