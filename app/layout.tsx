import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "2027 本科申请中心 · 同学试用",
  description: "本科申请进度、截止日期、材料清单与来源。",
  icons: { icon: "/tracker.svg" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
