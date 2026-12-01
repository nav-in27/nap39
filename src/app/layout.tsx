import { Suspense } from "react";
import type { Metadata } from "next";
import "./globals.css";
import { ShellLoader } from "@/components/layout/shell-loader";
import { ToastProvider } from "@/components/shared/toast-provider";

export const metadata: Metadata = {
  title: "MOT — AI Personal Study Companion",
  description: "Exam preparation workspace for college students.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full font-sans">
        <ToastProvider>
          <Suspense
            fallback={<div className="min-h-screen bg-background">{children}</div>}
          >
            <ShellLoader>{children}</ShellLoader>
          </Suspense>
        </ToastProvider>
      </body>
    </html>
  );
}
