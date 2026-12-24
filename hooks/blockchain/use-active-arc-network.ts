'use client'

import { useAccount, useChainId } from 'wagmi'
import { ARC_MAINNET_ID, ARC_TESTNET_ID, arcNetworkLabel, isArcChainId } from '@/lib/arc/networks'

/** The Arc network the interface is showing, and whether the wallet is on it. */
export function useActiveArcNetwork() {
  const { isConnected, chainId: walletChainId } = useAccount()
  const selected = useChainId()
  const chainId  = isArcChainId(selected) ? selected : ARC_TESTNET_ID

  return {
    chainId,
    label:         arcNetworkLabel(chainId),
    isMainnet:     chainId === ARC_MAINNET_ID,
    isWrongWallet: isConnected && walletChainId !== chainId,
  }
}
