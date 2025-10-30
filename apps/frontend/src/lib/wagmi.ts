import { createConfig, http } from "wagmi";
import { base, baseSepolia } from "wagmi/chains";

const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID) || 84532;
const chain = chainId === 8453 ? base : baseSepolia;

export const config = createConfig({
  chains: [chain],
  transports: {
    [chain.id]: http(process.env.NEXT_PUBLIC_RPC_URL),
  } as Record<typeof chain.id, ReturnType<typeof http>>,
});
