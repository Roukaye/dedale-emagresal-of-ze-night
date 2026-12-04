// Icône « écran d'accueil » (iPhone / iPad) : même dessin que icon.svg, en PNG 180×180.
import { ImageResponse } from "next/og";
import { iconDataUrl } from "@/lib/iconSvg";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    // eslint-disable-next-line @next/next/no-img-element
    <img width={180} height={180} alt="" src={iconDataUrl()} />,
    size,
  );
}
