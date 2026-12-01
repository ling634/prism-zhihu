import type { Metadata, Viewport } from "next";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "棱镜 Prism · 先看清分歧，再做判断",
  description: "从知乎公开回答摘要出发，把不同立场、适用条件和论据并排展开。保留分歧，回到出处。",
  applicationName: "棱镜 Prism",
  icons: { icon: "/icon.svg" },
  manifest: "/manifest.webmanifest"
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#F5F2EB" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
