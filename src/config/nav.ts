import { BRAND } from "@/config/brand";

export const NAV = [
  { href: "/run", label: "Run" },
  { href: "/forward", label: "Forward tests" },
  { href: "/method", label: "Method" },
  { href: "/token", label: BRAND.symbol },
] as const;

/** Every public route, for the sitemap. */
export const ROUTES = ["/", "/run", "/forward", "/method", "/token"] as const;
