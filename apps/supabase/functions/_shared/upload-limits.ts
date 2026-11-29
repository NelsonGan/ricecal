// How large an upload of each kind may be, kept apart from `r2.ts` so the jobs
// Worker can import it without the S3 signer: its chat-photos sweep deletes
// whatever got past the declared size, and it has to agree with the photos
// function on where that line is.

/** The kinds of image the app stores. `r2.ts` maps each to its prefix. */
export type AssetKind = 'meal' | 'avatar' | 'chat'

/**
 * The ceiling on one object, in bytes.
 *
 * A meal and an avatar are checked only against what the client declares (see
 * `r2.ts`). A chat photo is held to its ceiling for real: the photos function
 * will not sign one it finds larger, and the sweep deletes it. A chat photo is
 * the one upload anybody can make as often as they can send a message, so it
 * gets the smallest ceiling: the app sends a 1600-pixel JPEG that is a few
 * hundred kilobytes, and `apps/mobile/src/data/photos.ts` mirrors this figure.
 */
export const MAX_UPLOAD_BYTES: Record<AssetKind, number> = {
  meal: 10 * 1024 * 1024,
  avatar: 5 * 1024 * 1024,
  chat: 1024 * 1024,
}
