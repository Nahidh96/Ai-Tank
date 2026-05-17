import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "AI Tank",
  description: "Pitch to Marcus and the AI Tank investor panel",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} font-sans antialiased`}
      >
        <div className="relative min-h-screen overflow-hidden">
          <div
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-cyan-900/20 via-slate-950 to-slate-950"
            aria-hidden
          />
          <header className="relative z-10 border-b border-white/10 bg-black/40 backdrop-blur-md">
            <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
              <Link href="/" className="text-xl font-bold tracking-tight">
                <span className="bg-gradient-to-r from-cyan-300 to-blue-400 bg-clip-text text-transparent">
                  AI Tank
                </span>
              </Link>
              <nav className="flex gap-4 text-sm">
                <Link
                  href="/"
                  className="text-slate-400 transition hover:text-white"
                >
                  Pitch
                </Link>
                <Link
                  href="/scorecard"
                  className="text-slate-400 transition hover:text-white"
                >
                  Scorecard
                </Link>
              </nav>
            </div>
          </header>
          <main className="relative z-10 mx-auto max-w-6xl px-4 py-8">
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
