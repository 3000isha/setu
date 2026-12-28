import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DaanSetu",
  description: "Donor and donation management for NGOs",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
