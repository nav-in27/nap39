import type { Metadata } from "next";
import { ToastProvider } from "@/components/shared/toast-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "MOT — Study Companion & Adaptive Planner",
  description:
    "AI-assisted personal study manager: parse syllabi, analyze PYQ trends, schedule adaptive study plans, and review with active recall.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full font-sans">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
