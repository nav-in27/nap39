/**
 * Next.js server bootstrap hook.
 * Prioritizes IPv4 DNS answers in Node runtime to prevent multi-second NAT64 IPv6
 * connection stalls when calling Supabase on dual-stack/proxy networks.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const dns = await import("node:dns");
    dns.setDefaultResultOrder("ipv4first");
  }
}
