import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LeadMap",
  description: "Google Maps lead scraper & weak-SEO finder",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
