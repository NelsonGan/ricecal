import { ImageResponse } from "next/og";

import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";

export const alt = `${SITE_NAME}: ${SITE_TAGLINE}`;
export const size = { height: 630, width: 1200 };
export const contentType = "image/png";

/**
 * Every file the card draws, as bytes.
 *
 * Written as `fetch(new URL(..., import.meta.url))` because vinext reads that
 * exact shape at build time and inlines the file into the Worker bundle. A
 * Worker has no filesystem, so reading `public/` at request time fails. The
 * `.then` callback must stay `(res) => res.arrayBuffer()` for vinext to
 * recognise it.
 *
 * The faces are checked in rather than fetched from Google. The image renderer
 * has no weighted font fallback, so without the real file the headline comes
 * out in a system regular and reads as somebody else's app. They are cut to
 * the letters drawn here, because every byte ships in the Worker.
 *
 * Inside the handler rather than at module scope: a Worker may not `fetch`
 * while its module loads, so if the pattern ever stopped being inlined, only
 * this route would fail.
 */
const dataUrl = (type: string, bytes: ArrayBuffer) =>
  `data:image/${type};base64,${Buffer.from(bytes).toString("base64")}`;

/** The home page's first screen, at the size of a link in a chat. */
export default async function OpengraphImage() {
  const [icon, dish, hanken, baloo] = await Promise.all([
    fetch(new URL("../../public/icon-128.png", import.meta.url)).then((res) => res.arrayBuffer()),
    fetch(new URL("./og-dish.jpg", import.meta.url)).then((res) => res.arrayBuffer()),
    fetch(new URL("./fonts/hanken-grotesk-500.ttf", import.meta.url)).then((res) => res.arrayBuffer()),
    fetch(new URL("./fonts/baloo-2-800-wordmark.ttf", import.meta.url)).then((res) => res.arrayBuffer()),
  ]);

  return new ImageResponse(
    (
      <div
        style={{
          // The dish is a JPEG on this colour: change one and change the other,
          // in `scripts/dishes/render.py`.
          background: "#f8f8f6",
          color: "#171a18",
          display: "flex",
          fontFamily: "Hanken",
          height: "100%",
          width: "100%",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "64px 0 60px 64px",
            width: 580,
          }}
        >
          <div
            style={{
              alignItems: "center",
              display: "flex",
              fontFamily: "Baloo",
              fontSize: 42,
              gap: 16,
            }}
          >
            <img
              alt=""
              height={60}
              src={dataUrl("png", icon)}
              style={{ borderRadius: 14 }}
              width={60}
            />
            RiceCal
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: 78,
              letterSpacing: -2.8,
              lineHeight: 1.06,
            }}
          >
            <div style={{ display: "flex" }}>Calorie counter</div>
            <div style={{ display: "flex" }}>for Asian food</div>
          </div>
        </div>

        <div style={{ display: "flex", flex: 1, flexDirection: "column", alignItems: "center" }}>
          <img
            alt=""
            height={540}
            src={dataUrl("jpeg", dish)}
            style={{ marginTop: 4 }}
            width={540}
          />
          <div style={{ display: "flex", fontSize: 28, letterSpacing: -0.4, marginTop: -16 }}>
            <span>Nasi Lemak Ayam Goreng</span>
            <span style={{ color: "#5e655f", marginLeft: 14 }}>740 kcal</span>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { data: hanken, name: "Hanken", style: "normal", weight: 500 },
        { data: baloo, name: "Baloo", style: "normal", weight: 800 },
      ],
    },
  );
}
