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
 * the letters drawn here, and the dish to the size it is drawn at, because
 * every byte ships in the Worker.
 *
 * Inside the handler rather than at module scope: a Worker may not `fetch`
 * while its module loads, so if the pattern ever stopped being inlined, only
 * this route would fail.
 */
const pngDataUrl = (bytes: ArrayBuffer) =>
  `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`;

/** The home page's first screen, at the size of a link in a chat. */
export default async function OpengraphImage() {
  const [icon, dish, anek, baloo] = await Promise.all([
    fetch(new URL("../../public/icon-128.png", import.meta.url)).then((res) => res.arrayBuffer()),
    fetch(new URL("./og-dish.png", import.meta.url)).then((res) => res.arrayBuffer()),
    fetch(new URL("./fonts/anek-latin-650.ttf", import.meta.url)).then((res) => res.arrayBuffer()),
    fetch(new URL("./fonts/baloo-2-800-wordmark.ttf", import.meta.url)).then((res) => res.arrayBuffer()),
  ]);

  return new ImageResponse(
    (
      <div
        style={{
          background: "#FFFFFF",
          color: "#15201A",
          display: "flex",
          fontFamily: "Anek",
          height: "100%",
          padding: 40,
          width: "100%",
        }}
      >
        <div
          style={{
            display: "flex",
            flex: 1,
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "8px 0",
          }}
        >
          <div
            style={{
              alignItems: "center",
              display: "flex",
              fontFamily: "Baloo",
              fontSize: 44,
              gap: 16,
            }}
          >
            <img
              alt=""
              height={64}
              src={pngDataUrl(icon)}
              style={{ borderRadius: 14 }}
              width={64}
            />
            RiceCal
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: 88,
              letterSpacing: -3,
              lineHeight: 0.98,
            }}
          >
            <div style={{ display: "flex" }}>Calorie counter</div>
            <div style={{ display: "flex" }}>for Asian food</div>
          </div>
        </div>

        <div
          style={{
            background: "#F0F2F0",
            borderRadius: 24,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "36px 36px 26px",
            width: 480,
          }}
        >
          <img
            alt=""
            height={270}
            src={pngDataUrl(dish)}
            style={{ marginLeft: 4 }}
            width={400}
          />
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ alignItems: "flex-end", display: "flex" }}>
              <div
                style={{
                  display: "flex",
                  fontSize: 150,
                  letterSpacing: -6,
                  lineHeight: 0.9,
                }}
              >
                740
              </div>
              <div style={{ display: "flex", fontSize: 32, marginLeft: 14 }}>kcal</div>
            </div>
            <div style={{ display: "flex", fontSize: 28 }}>Nasi Lemak Ayam Goreng</div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { data: anek, name: "Anek", style: "normal", weight: 600 },
        { data: baloo, name: "Baloo", style: "normal", weight: 800 },
      ],
    },
  );
}
