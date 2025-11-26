"use client";

import { useEffect, useState } from "react";
import sdk from "@farcaster/miniapp-sdk";

// Import type from miniapp-sdk
type MiniAppContext = {
  client: {
    platformType?: string;
    clientFid: number;
    added: boolean;
    notificationDetails?: unknown;
    safeAreaInsets?: {
      top: number;
      bottom: number;
      left: number;
      right: number;
    };
  };
  user: {
    fid: number;
    username?: string;
    displayName?: string;
    pfpUrl?: string;
    location?: {
      placeId: string;
      description: string;
    };
  };
  location?: unknown;
  features?: {
    haptics: boolean;
    cameraAndMicrophoneAccess?: boolean;
  };
};

export function useFarcasterContext() {
  const [context, setContext] = useState<MiniAppContext | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [isFarcasterApp, setIsFarcasterApp] = useState(false);
  const [hasEthereumProvider, setHasEthereumProvider] = useState(false);
  const [detectedWalletAddress, setDetectedWalletAddress] = useState<
    string | null
  >(null);

  useEffect(() => {
    let isActive = true;
    let readySignaled = false;

    const signalReady = () => {
      if (readySignaled) return;
      try {
        sdk.actions.ready();
      } catch (error) {
        console.warn("Failed to signal Farcaster ready state:", error);
      }
      readySignaled = true;
    };

    const initFarcaster = async () => {
      if (typeof window === "undefined") {
        if (isActive) {
          setIsReady(true);
        }
        return;
      }

      const userAgent = window.navigator.userAgent ?? "";
      const isEmbedded = (() => {
        try {
          return window.parent !== window || window.self !== window.top;
        } catch (_error) {
          return true;
        }
      })();
      const isNativeFarcaster = /Farcaster|Warpcast/i.test(userAgent);
      const detected = isEmbedded || isNativeFarcaster;

      if (isActive) {
        setIsFarcasterApp(detected);
        if (!detected) {
          setHasEthereumProvider(false);
          setDetectedWalletAddress(null);
        }
      }

      try {
        if (detected) {
          signalReady();

          let ctx: MiniAppContext | null = null;
          try {
            ctx = await sdk.context;
          } catch (ctxError) {
            console.error("Failed to retrieve Farcaster context:", ctxError);
          }

          let provider: any | undefined;
          if (sdk.wallet?.getEthereumProvider) {
            try {
              provider = await sdk.wallet.getEthereumProvider();
            } catch (providerError) {
              console.warn(
                "Failed to acquire Farcaster Ethereum provider:",
                providerError,
              );
            }
          }

          if (!isActive) {
            return;
          }

          setContext(ctx ?? null);

          if (provider) {
            setHasEthereumProvider(true);

            if (typeof window !== "undefined") {
              const globalWindow = window as typeof window & { ethereum?: any };
              try {
                const existingEthereum = globalWindow.ethereum;
                const farcasterProvider = provider as any;

                if (!farcasterProvider.isFarcaster) {
                  try {
                    farcasterProvider.isFarcaster = true;
                  } catch {
                    // Property might be read-only – ignore
                  }
                }

                if (
                  existingEthereum &&
                  existingEthereum !== farcasterProvider
                ) {
                  const providersSet = new Set<any>();
                  if (Array.isArray(existingEthereum.providers)) {
                    existingEthereum.providers.forEach((prov: any) =>
                      providersSet.add(prov),
                    );
                  } else {
                    providersSet.add(existingEthereum);
                  }
                  providersSet.add(farcasterProvider);
                  farcasterProvider.providers = Array.from(providersSet);
                } else if (!Array.isArray(farcasterProvider.providers)) {
                  farcasterProvider.providers = [farcasterProvider];
                }

                globalWindow.ethereum = farcasterProvider;
              } catch (assignError) {
                console.warn(
                  "Unable to attach Farcaster provider to window.ethereum:",
                  assignError,
                );
              }
            }

            try {
              setDetectedWalletAddress(null);
              const providerAny = provider as any;
              if (typeof providerAny?.request === "function") {
                let accounts: unknown;
                try {
                  accounts = await providerAny.request({
                    method: "eth_accounts",
                  });
                } catch (accountsError) {
                  console.warn(
                    "Farcaster provider eth_accounts failed:",
                    accountsError,
                  );
                }

                if (
                  (!Array.isArray(accounts) || accounts.length === 0) &&
                  typeof providerAny.request === "function"
                ) {
                  try {
                    accounts = await providerAny.request({
                      method: "eth_requestAccounts",
                    });
                  } catch (requestError) {
                    console.warn(
                      "Farcaster provider eth_requestAccounts failed:",
                      requestError,
                    );
                  }
                }

                if (
                  isActive &&
                  Array.isArray(accounts) &&
                  accounts.length > 0
                ) {
                  setDetectedWalletAddress(accounts[0] ?? null);
                }
              }
            } catch (walletError) {
              console.warn(
                "Failed to initialize Farcaster wallet provider:",
                walletError,
              );
            }
          } else {
            setHasEthereumProvider(false);
            setDetectedWalletAddress(null);
          }
        }
      } catch (error) {
        console.error("Failed to initialize Farcaster environment:", error);
        if (detected) {
          signalReady();
        }
      } finally {
        if (isActive) {
          setIsReady(true);
        }
      }
    };

    initFarcaster();

    return () => {
      isActive = false;
    };
  }, []);

  return {
    context,
    isReady,
    isFarcaster: isFarcasterApp,
    user: context?.user,
    walletAddress: detectedWalletAddress,
    hasWalletProvider: hasEthereumProvider,
  };
}

export function openUrl(url: string) {
  if (typeof window !== "undefined" && sdk) {
    sdk.actions.openUrl(url);
  } else {
    window.open(url, "_blank");
  }
}

export function close() {
  if (typeof window !== "undefined" && sdk) {
    sdk.actions.close();
  }
}
