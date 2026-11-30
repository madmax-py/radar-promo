import type { Metadata } from "next";
import { AdminPainel } from "@/components/AdminPainel";

export const metadata: Metadata = {
  title: "Admin · Radar de Promoções",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <AdminPainel />;
}
