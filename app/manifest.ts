import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/brand";

/** The installable app is the cafe's (D-108): its name, cream and ink, its "BBC" icon. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${BRAND.name} · Order ahead`,
    short_name: BRAND.name,
    description: `Order ahead from ${BRAND.business} and know when your food is ready. Ordering by ${BRAND.system}.`,
    start_url: "/",
    display: "standalone",
    background_color: "#EEE3C7",
    theme_color: "#1F1F1F",
    icons: [
      { src: "/brand/bbc-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/bbc-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
