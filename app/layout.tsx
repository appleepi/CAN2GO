import type { Metadata, Viewport } from "next";
// Self-hosted fonts (§11; never a runtime Google Fonts call).
// Big Shoulders with its optical-size axis (opsz 10–72, wght 100–900): D-10.
import "@fontsource-variable/big-shoulders/opsz.css";
import "@fontsource-variable/figtree";
import "./globals.css";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: {
    default: `${BRAND.name} · Order ahead`,
    template: `%s | ${BRAND.name}`,
  },
  description: `Order ahead from ${BRAND.business}, get a pickup number and know when your food is ready. Ordering by ${BRAND.system}.`,
  applicationName: BRAND.name,
};

export const viewport: Viewport = {
  themeColor: "#1F1F1F", // ink: the browser bar continues the header board (D-106, D-108)
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
