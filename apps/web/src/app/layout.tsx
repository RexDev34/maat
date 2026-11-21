import type { Metadata } from "next";
import { Outfit, Plus_Jakarta_Sans } from "next/font/google";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { LanguageProvider } from "@/context/LanguageContext";
import { AlertModalProvider } from "@/context/AlertModalContext";
import ScrollIndicatorListener from "@/components/layout/ScrollIndicatorListener";
import "./globals.css";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "MAAT - Plataforma de Administración / Business Platform",
  description: "SaaS multi-tenant para administración de negocios / Multi-tenant business management SaaS",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className={`${outfit.variable} ${jakarta.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                var l = localStorage.getItem('maat_preferred_language') || (navigator.language && navigator.language.startsWith('en') ? 'en' : 'es');
                document.documentElement.lang = l;
              } catch (e) {}
            `,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <LanguageProvider>
          <AlertModalProvider>
            <AuthProvider>
              <ScrollIndicatorListener />
              {children}
            </AuthProvider>
          </AlertModalProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}

