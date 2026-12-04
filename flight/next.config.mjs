import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
// webgazer's ESM entry uses extensionless relative imports that webpack 5 rejects (see .kiro/workflow/README.md, Open risks).
const webgazerBundle = path.join(repoRoot, "gaze-core", "node_modules", "webgazer", "dist", "webgazer.commonjs2.js");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // SWC's minifier turns an inlined WebAssembly string in the globe chunk into a template
  // literal with octal escapes, which browsers refuse to parse ("Loading chunk 836 failed").
  // Terser keeps the string valid.
  swcMinify: false,
  transpilePackages: ["@gaze/core"],
  experimental: { externalDir: true, outputFileTracingRoot: repoRoot },
  eslint: { ignoreDuringBuilds: true },
  webpack(config) {
    config.resolve.alias = { ...config.resolve.alias, webgazer: webgazerBundle };
    config.resolve.fallback = { ...config.resolve.fallback, fs: false, path: false, crypto: false };
    return config;
  },
};

export default nextConfig;
