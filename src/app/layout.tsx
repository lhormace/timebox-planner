import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { APP_VERSION, COMMIT_DATE } from "@/lib/buildInfo";
import "./globals.css";
import { ServerGate } from "@/components/common/ServerGate";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Built on CI in UTC, so pin the time zone ("sv-SE" formats as yyyy-MM-dd HH:mm:ss).
const buildStamp = COMMIT_DATE
  ? new Date(COMMIT_DATE).toLocaleString("sv-SE", { timeZone: "Asia/Tokyo" }).slice(0, 16)
  : "unknown";

export const metadata: Metadata = {
  title: `Timebox Planner v${APP_VERSION} (${buildStamp})`,
  description: "Timebox Planner",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ServerGate>{children}</ServerGate>
      </body>
    </html>
  );
}
