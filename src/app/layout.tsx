import type { Metadata } from "next";
import { SiteShell } from "@/app/site-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "Socios | Centro de Jubilados",
  description: "Administración del padrón de socios del centro de jubilados.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" data-theme="light" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("socios-theme");if(t==="dark"||t==="light"||t==="contrast"||t==="warm"){document.documentElement.setAttribute("data-theme",t)}else{document.documentElement.setAttribute("data-theme",window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light")}}catch(e){}})()`,
          }}
        />
      </head>
      <body><SiteShell>{children}</SiteShell></body>
    </html>
  );
}