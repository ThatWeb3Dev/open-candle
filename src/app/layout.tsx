import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { AppProvider } from "@/components/app";
import { AuthModal, Footer, Header, MobileNav, RealModal } from "@/components/shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "Open Candle — your first trade, without the fear",
  description: "Demo-trade 100 Solana assets with $1,000. No email, no OTP. Live data by CoinGecko API.",
  twitter: { card: "summary_large_image", site: "@UseOpenCandle", creator: "@UseOpenCandle" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem("oc_theme")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}`,
          }}
        />
      </head>
      <body>
        <AppProvider>
          <Header />
          <main>{children}</main>
          <Footer />
          <AuthModal />
          <RealModal />
          <MobileNav />
        </AppProvider>
      </body>
    </html>
  );
}
