import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DEVSPACE — Build without limits",
  description: "Your workspace for coding, AI-powered building, and app creation.",
  manifest: "/manifest.webmanifest",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
