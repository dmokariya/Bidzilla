import type { Metadata } from "next";
import "./globals.css";
import { Sidebar } from "@/components/sidebar";

export const metadata: Metadata = {
  title: {
    default: "BidZilla — Commercial Intelligence Terminal",
    template: "%s · BidZilla",
  },
  description:
    "Local commercial intelligence and opportunity engine for Indian procurement, HS-code trade analysis and deterministic deal evaluation.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen">
        <div className="flex min-h-screen flex-col md:flex-row">
          <Sidebar />
          <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
            <div className="mx-auto w-full max-w-[1500px]">{children}</div>
          </main>
        </div>
      </body>
    </html>
  );
}
