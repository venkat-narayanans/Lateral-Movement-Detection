import type { Metadata } from "next";
import { IBM_Plex_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { ReplayProvider } from "@/lib/replay";
import { AppShell } from "@/components/AppShell";

const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "LMD · Lateral Movement SOC",
  description: "Analyst console for the real-LANL lateral-movement detection pipeline",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plexSans.variable} ${jetbrainsMono.variable}`}>
      <body className="h-screen overflow-hidden bg-soc-bg font-sans text-[13px] text-soc-text">
        <ReplayProvider>
          <AppShell>{children}</AppShell>
        </ReplayProvider>
      </body>
    </html>
  );
}
