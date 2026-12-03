import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "GAZE | Play with your eyes",
  description: "Three browser games you control with where you look: FLIGHT, FIND and JUDGE. A webcam is all you need.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="scroll-smooth">
      <body className="bg-background font-sans text-text-primary antialiased">{children}</body>
    </html>
  );
}