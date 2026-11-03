/** @type {import('next').NextConfig} */
const nextConfig = {
  // The E2E test server (testing/run-tests.mjs) builds into its own directory so it
  // never touches the .next/ cache of a developer's running `npm run dev`.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // The Docker image (see Dockerfile) sets NEXT_OUTPUT=standalone to get a
  // self-contained server.js with only the node_modules it needs.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  experimental: {
    serverComponentsExternalPackages: ['mysql2'],
  },
};

module.exports = nextConfig;

