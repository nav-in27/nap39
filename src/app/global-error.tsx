"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center bg-[#f6f3ec] p-4 font-sans text-[#221f1a]">
        <div className="w-full max-w-md rounded-2xl border border-[#e5dfd3] bg-white p-7 text-center shadow-sm">
          <p className="text-[11px] font-bold tracking-wider text-[#9a3412] uppercase">
            nap39 · Recovery Mode
          </p>
          <h1 className="mt-2 text-xl font-bold">
            Application encountered an error
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#6b655b]">
            Something unexpected disrupted rendering. Reloading usually resolves temporary connection hiccups.
          </p>
          {error.digest && (
            <p className="mt-2 text-[11px] text-[#6b655b]">
              Error ID: {error.digest}
            </p>
          )}
          <div className="mt-5 flex justify-center gap-2">
            <button
              type="button"
              onClick={reset}
              className="rounded-xl bg-[#221f1a] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
            >
              Try Again
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
