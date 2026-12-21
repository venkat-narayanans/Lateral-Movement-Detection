import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ReplayProvider } from "@/lib/replay";
import { ThemeProvider } from "@/lib/theme";
import { AppShell } from "@/components/AppShell";

const geistSans = Geist({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('lmd-theme');var t=(s==='light'||s==='dark')?s:'light';var r=document.documentElement;r.classList.remove('light','dark');r.classList.add(t);r.style.colorScheme=t;}catch(e){}})();`;

export const metadata: Metadata = {
  title: "LMD · Lateral Movement Analytics",
  description: "Analyst console for the real-LANL lateral-movement detection pipeline",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} light`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-background font-sans text-sm text-foreground antialiased">
        <ThemeProvider>
          <ReplayProvider>
            <AppShell>{children}</AppShell>
          </ReplayProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
