/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  serverExternalPackages: ["@libsql/client"],
  images: { remotePatterns: [{ protocol: "https", hostname: "**.coingecko.com" }] },
};
export default nextConfig;
