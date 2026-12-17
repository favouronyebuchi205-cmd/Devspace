import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@devspace/agent", "@devspace/sandbox"],
};

export default nextConfig;
