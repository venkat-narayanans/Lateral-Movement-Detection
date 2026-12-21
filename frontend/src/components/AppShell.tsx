"use client";

import { useState } from "react";
import { Sidebar } from "./Sidebar";
import { ReplayBar } from "./ReplayBar";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [navOpen, setNavOpen] = useState(false);

  return (
    <div className="min-h-dvh bg-background">
      <Sidebar open={navOpen} onClose={() => setNavOpen(false)} />
      <div className="flex min-h-dvh flex-col md:pl-64">
        <ReplayBar navOpen={navOpen} onToggleNav={() => setNavOpen((v) => !v)} />
        <main className="flex-1 p-4 sm:p-5">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
