import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['pg', 'pg-pool'],
  outputFileTracingRoot: path.join(__dirname),
};

export default nextConfig;
