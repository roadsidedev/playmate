"use client";

import { useEffect } from "react";
import { useRouter, useParams } from "next/navigation";

export default function JoinPage() {
  const router = useRouter();
  const params = useParams();
  const code = params?.code as string;

  useEffect(() => {
    if (code) {
      // Redirect to home page with the invite code in the URL hash
      // The home page will detect this and auto-fill the invite code
      router.push(`/?invite=${code.toUpperCase()}`);
    } else {
      // No code provided, redirect to home
      router.push("/");
    }
  }, [code, router]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 to-pink-50 flex items-center justify-center">
      <div className="bg-white rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
        <div className="animate-pulse mb-4">
          <div className="text-6xl mb-4">🎮</div>
          <h1 className="text-2xl font-bold text-gray-800 mb-2">
            Joining Game...
          </h1>
          <p className="text-gray-600">
            Redirecting you to Onchain Checkers
          </p>
        </div>
      </div>
    </div>
  );
}
