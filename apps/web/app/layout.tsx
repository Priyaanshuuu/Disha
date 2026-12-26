import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

// System fonts keep the demo build free of external font fetches.
export const metadata: Metadata = {
  title: "Disha — voice-first portal guide",
  description:
    "A voice-first side-panel guide for Indian government websites, with a local offline backup.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
