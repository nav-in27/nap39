"use client";

import type { ReactNode } from "react";
import { SWRConfig } from "swr";

async function defaultJsonFetcher<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    credentials: "same-origin",
  });
  if (!response.ok) {
    throw new Error(`Request failed (${response.status})`);
  }
  return (await response.json()) as T;
}

export function SwrProvider({ children }: { children: ReactNode }) {
  return (
    <SWRConfig
      value={{
        fetcher: defaultJsonFetcher,
        revalidateOnFocus: false,
        revalidateIfStale: true,
        dedupingInterval: 10_000,
        keepPreviousData: true,
        errorRetryCount: 1,
      }}
    >
      {children}
    </SWRConfig>
  );
}
