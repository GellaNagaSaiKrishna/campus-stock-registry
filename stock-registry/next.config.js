/** @type {import('next').NextConfig} */
const nextConfig = {
  // The E2E test server (testing/run-tests.mjs) builds into its own directory so it
  // never touches the .next/ cache of a developer's running `npm run dev`.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  experimental: {
    serverComponentsExternalPackages: ['mysql2'],
  },
};

module.exports = nextConfig;

