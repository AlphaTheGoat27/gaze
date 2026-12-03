import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "JUDGE | Spot the danger",
  description: "Spot the hazards in a scene using only your eyes. An educational simulation.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-background font-sans text-text-primary antialiased">{children}</body>
    </html>
  );
}