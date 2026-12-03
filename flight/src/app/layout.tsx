import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "FLIGHT | Explore the real world",
  description: "Fly a paper airplane over the real Earth with your eyes.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="stylesheet" href="/cesium/Widgets/widgets.css" />
      </head>
      <body className="bg-background font-sans text-text-primary antialiased">{children}</body>
    </html>
  );
}