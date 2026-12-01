import type { Metadata } from "next";
import { AdminPainel } from "@/components/AdminPainel";

export const metadata: Metadata = {
  title: "Admin · Radar Promo",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <AdminPainel />;
}
