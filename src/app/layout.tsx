import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CartWise — Quick-Commerce Price Comparison",
  description:
    "Compare grocery prices, unit costs, ETAs, and delivery fees across Blinkit, Zepto, and Swiggy Instamart.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
