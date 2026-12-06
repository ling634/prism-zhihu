import type { Metadata, Viewport } from "next";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "./globals.css";
import "./reading-system.css";

export const metadata: Metadata = {
  title: "棱镜 Prism · 一个问题的不同切面",
  description: "从知乎公开回答摘要出发，把不同立场、适用条件和论据并排展开。保留分歧，回到出处。",
  applicationName: "棱镜 Prism",
  icons: { icon: "/icon.svg" },
  manifest: "/manifest.webmanifest"
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f7f9fc" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
