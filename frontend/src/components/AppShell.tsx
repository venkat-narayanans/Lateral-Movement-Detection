"use client";

import { useState } from "react";
import { Sidebar } from "./Sidebar";
import { ReplayBar } from "./ReplayBar";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [navOpen, setNavOpen] = useState(false);

  return (
    <div className="flex h-full">
      <Sidebar open={navOpen} onClose={() => setNavOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <ReplayBar navOpen={navOpen} onToggleNav={() => setNavOpen((v) => !v)} />
        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1680px] p-4 sm:p-5">{children}</div>
        </main>
      </div>
    </div>
  );
}
