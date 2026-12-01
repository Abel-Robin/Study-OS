import type { Metadata } from "next";
import "./globals.css";
import { AppNav } from "@/components/nav/app-nav";

export const metadata: Metadata = {
  title: "Study OS",
  description: "A quiet exam-prep desk with sheets, focus sessions and quests.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <div className="mx-auto flex min-h-screen w-full max-w-6xl">
          <AppNav />
          <div className="flex min-h-screen min-w-0 flex-1 flex-col px-4 pb-28 sm:px-6 md:pb-10">
            <main className="flex-1 py-6 md:py-8">{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}
