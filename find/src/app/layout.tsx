import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "FIND | Discover what is hidden",
  description: "Find hidden objects in a busy scene using only your eyes.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-background font-sans text-text-primary antialiased">{children}</body>
    </html>
  );
}