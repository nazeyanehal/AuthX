import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AuthX – Medical Image Authentication",
  description: "Intelligent Medical Image Authentication and Copyright Protection",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
