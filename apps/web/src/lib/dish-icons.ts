/**
 * The picture vocabulary the phone screens draw from.
 *
 * Seven dishes have their own icon and the generic food icons fill the rest. At
 * 24-26px an icon reads as a shape and a colour, so a bowl of laksa standing in
 * for a bowl of phở costs nothing — which is why these are named for what they
 * look like rather than what they are.
 *
 * When a dish gets its own icon, add it to `scripts/phone-icons.mjs`, which
 * makes the sized copies these name, and point the entry at the new file.
 */

export const BOWL_NOODLE = "/dishes/phone/laksa.webp";
export const BOWL_SOUP = "/dishes/phone/bak-kut-teh.webp";
export const PLATE_FRIED = "/dishes/phone/char-kuey-teow.webp";
export const PLATE_FRIED_ALT = "/dishes/phone/mee-goreng.webp";
export const PLATE_RICE = "/dishes/phone/nasi-lemak.webp";
export const PLATE_CURRY_RICE = "/dishes/phone/nasi-kandar.webp";
export const GRILLED = "/dishes/phone/ikan-bakar.webp";

/** Generic enough to stand in for a raw ingredient as well as a dish. */
export const MEAT = "/dishes/phone/chicken-drumstick.webp";
export const COCONUT = "/dishes/phone/coconut.webp";
export const POT = "/dishes/phone/cooking-pot.webp";
export const PLATE = "/dishes/phone/portion-plate.webp";
export const STARCH = "/dishes/phone/potato.webp";
