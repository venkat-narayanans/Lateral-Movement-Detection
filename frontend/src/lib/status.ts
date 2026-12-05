"use client";

import { useEffect, useState } from "react";
import { api, type Status } from "./api";

// The status payload (model, threshold, export provenance) is fixed for the
// lifetime of the backend process, so one fetch is shared by every page.
let cached: Status | null = null;
let pending: Promise<Status> | null = null;

export function useStatus(): Status | null {
  const [status, setStatus] = useState<Status | null>(cached);
  useEffect(() => {
    if (cached) return;
    pending ??= api<Status>("/api/status");
    pending
      .then((value) => {
        cached = value;
        setStatus(value);
      })
      .catch(() => {
        pending = null;
      });
  }, []);
  return status;
}

export const DEFAULT_THRESHOLD = 0.01506;
