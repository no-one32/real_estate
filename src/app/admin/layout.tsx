import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Axis",
  icons: { icon: "/branding/axis-icon.png" },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
