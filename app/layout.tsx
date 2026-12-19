import "./style.css";
import { currentAdmin } from "./session";
import { startupScript } from "./themes/startup";
import morning from "../themes/pixel/assets/morning.png";
import afternoon from "../themes/pixel/assets/afternoon.png";
import evening from "../themes/pixel/assets/evening.png";
import night from "../themes/pixel/assets/night.png";

// Let Next fingerprint the bundled images without putting their bytes in every HTML response.
const images = JSON.stringify({
  "assets/morning.png": morning.src,
  "assets/afternoon.png": afternoon.src,
  "assets/evening.png": evening.src,
  "assets/night.png": night.src,
});

export default async function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script data-admin={await currentAdmin()} data-images={images} dangerouslySetInnerHTML={{ __html: startupScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
