import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Radar de Promoções",
  description: "Ofertas de hardware dos canais de promoção do Telegram, com histórico de preço e montador de PC.",
};

export const viewport: Viewport = {
  colorScheme: "light dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className="font-sans">
      <body>{children}</body>
    </html>
  );
}
