import Script from "next/script";
import type { Metadata, Viewport } from "next";
import { deva, doto, inter } from "@/lib/fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "OSHO REFRAMED ECOSYSTEM",
  description: "Audio → animated 9:16 storytelling reel for Instagram, YouTube Shorts and Facebook — free, in your browser.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#000000",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${deva.variable} ${doto.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-background text-foreground">
        {/* apply the saved light/dark theme before paint */}
        <Script id="ore-theme" strategy="beforeInteractive">{`try{if(localStorage.getItem("ore.theme")==="light")document.documentElement.classList.add("light")}catch(e){}`}</Script>
        {children}
      </body>
    </html>
  );
}
