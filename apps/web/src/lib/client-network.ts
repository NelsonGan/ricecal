/**
 * The network a public request is charged to: an IPv4 address, or the /64 an
 * IPv6 address is in. A home or a phone is handed a whole /64 and picks its own
 * address inside it, often a new one every day, so the single address names
 * neither the customer nor the device.
 *
 * Anything that is not an address comes back as it was given. Cloudflare writes
 * this header, so that is a test or a mistake, and it still gets a limit.
 *
 * The catalogue Worker has its own copy (`client-network.ts` there), because the
 * website is built and checked without the rest of the repository. Change both.
 */
export function clientNetwork(ip: string): string {
  if (!ip.includes(":")) return ip;
  // An IPv4 address written as IPv6 (`::ffff:203.0.113.7`) is that address.
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1];

  const [head, tail, extra] = ip.toLowerCase().split("::");
  if (extra !== undefined) return ip;
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  // `::` stands for however many zero groups make eight.
  const groups =
    tail === undefined
      ? left
      : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  const prefix = groups.slice(0, 4);
  if (groups.length < 7 || !prefix.every((group) => /^[0-9a-f]{1,4}$/.test(group))) return ip;
  return `${prefix.map((group) => group.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}
