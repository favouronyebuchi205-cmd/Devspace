import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SABI AI — Your intelligent workspace",
  description: "A hybrid AI assistant built around your work, ideas and everyday tasks.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
