import type { NextConfig } from 'next'

const isDev     = process.env.NODE_ENV === 'development'
const isPreview = process.env.VERCEL_ENV === 'preview'
const origin    = (url: string | undefined) => { try { return url ? new URL(url).origin : '' } catch { return '' } }
const vercel    = isPreview ? 'https://vercel.live' : ''   // preview comment toolbar

// Wallet libraries need inline styles and Next.js needs inline scripts, but scripts can
// only be loaded from this domain and data can only be sent to the services listed here.
const csp = [
  `default-src 'self'`,
  `script-src 'self' 'unsafe-inline' ${isDev ? `'unsafe-eval'` : ''} ${vercel}`,
  `style-src 'self' 'unsafe-inline' ${vercel}`,
  `img-src 'self' data: blob: https:`,
  `font-src 'self' data: https://fonts.reown.com ${vercel}`,
  `worker-src 'self' blob:`,
  [
    `connect-src 'self'`,
    'https://rpc.mainnet.arc.io https://rpc.testnet.arc.io',
    origin(process.env.NEXT_PUBLIC_ARC_MAINNET_RPC_URL), origin(process.env.NEXT_PUBLIC_ARC_TESTNET_RPC_URL),
    origin(process.env.NEXT_PUBLIC_SUPABASE_URL),
    'https://iris-api.circle.com https://iris-api-sandbox.circle.com',
    'https://*.walletconnect.com wss://*.walletconnect.com https://*.walletconnect.org wss://*.walletconnect.org',
    'https://*.reown.com https://*.web3modal.org https://*.web3modal.com',
    'https://*.coinbase.com wss://*.coinbase.com https://*.metamask.io wss://*.metamask.io',
    isPreview ? 'https://vercel.live wss://*.pusher.com' : '', isDev ? 'ws: http://localhost:* http://127.0.0.1:*' : '',
  ].join(' '),
  `frame-src https://*.walletconnect.com https://*.walletconnect.org https://*.reown.com ${vercel}`,
  `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`,
].map((d) => d.replace(/\s+/g, ' ').trim()).join('; ')

const nextConfig: NextConfig = {
  // Style rules are checked with `npm run lint`; type errors do stop the build.
  eslint: { ignoreDuringBuilds: true },
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ['solc'],

  webpack: (config) => {
    config.externals.push('pino-pretty', 'lokijs', 'encoding')
    // Optional React Native dependency of the MetaMask SDK, never used in browsers.
    config.resolve.alias['@react-native-async-storage/async-storage'] = false
    return config
  },

  async headers() {
    return [{
      source: '/(.*)',
      headers: [
        { key: 'Content-Security-Policy',   value: csp },
        { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
        { key: 'X-Frame-Options',           value: 'DENY' },
        { key: 'X-Content-Type-Options',    value: 'nosniff' },
        { key: 'Referrer-Policy',           value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy',        value: 'camera=(), microphone=(), geolocation=(), payment=()' },
      ],
    }]
  },
}

export default nextConfig
