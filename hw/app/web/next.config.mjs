/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  serverExternalPackages: ["pg"],
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
