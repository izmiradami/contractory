// Contractory — Wagmi + RainbowKit configuration

import { http } from 'wagmi'
import { getDefaultConfig } from '@rainbow-me/rainbowkit'
import { ARC_CHAINS, arcMainnet, arcTestnet } from '@/lib/arc/networks'

const walletConnectProjectId =
  process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || 'contractory-dev'

export const wagmiConfig = getDefaultConfig({
  appName:    'Contractory',
  projectId:  walletConnectProjectId,
  chains:     ARC_CHAINS,
  transports: { [arcTestnet.id]: http(), [arcMainnet.id]: http() },
  ssr:        true,
})
