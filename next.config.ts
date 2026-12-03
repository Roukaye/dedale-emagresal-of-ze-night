import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Une seule instance WebGL en dev (évite le double montage de React StrictMode)
  reactStrictMode: false,
};

export default nextConfig;
