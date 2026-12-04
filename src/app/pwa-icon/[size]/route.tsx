// Icônes PNG de l'app installée (Android / iPhone « Sur l'écran d'accueil ») : /pwa-icon/192 et /pwa-icon/512.
import { ImageResponse } from "next/og";
import { iconDataUrl } from "@/lib/iconSvg";

export async function GET(_req: Request, ctx: { params: Promise<{ size: string }> }) {
  const { size } = await ctx.params;
  const s = size === "512" ? 512 : 192;
  return new ImageResponse(
    // eslint-disable-next-line @next/next/no-img-element
    <img width={s} height={s} alt="" src={iconDataUrl()} />,
    { width: s, height: s, headers: { "Cache-Control": "public, max-age=86400, immutable" } },
  );
}
