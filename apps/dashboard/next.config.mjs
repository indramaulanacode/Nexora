/** @type {import('next').NextConfig} */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dashboardDir = path.dirname(fileURLToPath(import.meta.url));
const nextConfig = {
  transpilePackages: ['@nexora/sdk-js'],
  turbopack: {
    root: path.resolve(dashboardDir, '../..')
  },
  experimental: {
    useTypeScriptCli: false
  }
};

export default nextConfig;
