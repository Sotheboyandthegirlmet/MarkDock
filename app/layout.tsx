import "./style.css";
import { startupScript } from "./themes/startup";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: startupScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
