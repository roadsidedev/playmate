import { createConfig, http } from "wagmi";
import { base, baseSepolia } from "wagmi/chains";
import { injected } from "wagmi/connectors";

const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID) || 84532;
const chain = chainId === 8453 ? base : baseSepolia;

export const config = createConfig({
  chains: [base, baseSepolia],
  connectors: [
    injected({
      target() {
        return {
          id: 'farcaster',
          name: 'Farcaster Wallet',
          provider: typeof window !== 'undefined' ? window.ethereum : undefined,
        };
      },
    }),
  ],
  transports: {
    [base.id]: http(process.env.NEXT_PUBLIC_RPC_URL),
    [baseSepolia.id]: http(process.env.NEXT_PUBLIC_RPC_URL),
  },
  ssr: true, // Enable SSR support to prevent hydration errors
});
