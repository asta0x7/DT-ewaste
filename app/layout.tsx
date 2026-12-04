import type { Metadata } from "next";
import "leaflet/dist/leaflet.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "NEXUS | Recycle Today. Protect Tomorrow.",
  description: "Discover smarter ways to recycle electronics, schedule doorstep pickups, and find nearby e-waste recycling centers.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
