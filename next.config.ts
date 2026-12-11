import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: "standalone",
  // Trace from this project only, so the standalone server lands directly in
  // .next/standalone/server.js rather than nested under parent folders.
  outputFileTracingRoot: import.meta.dirname,
  compiler: {
    styledComponents: true,
  },
};

export default nextConfig;
