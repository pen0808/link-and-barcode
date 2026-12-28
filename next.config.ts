import type { NextConfig } from "next";

const isGhPages = process.env.GITHUB_PAGES === "true";
const repo = process.env.GITHUB_REPOSITORY?.split("/")[1] || "";
// User/Org pages (repo ends with .github.io) are served from root, project pages from /<repo>
const basePath = isGhPages && repo && !repo.endsWith(".github.io") ? `/${repo}` : "";

const nextConfig: NextConfig = {
  ...(isGhPages ? { output: "export" } : {}),
  basePath,
  assetPrefix: basePath || undefined,
  images: { unoptimized: true },
  serverExternalPackages: ["@prisma/client"],
  trailingSlash: isGhPages,
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
    NEXT_PUBLIC_STATIC_EXPORT: String(isGhPages),
  },
};

export default nextConfig;
