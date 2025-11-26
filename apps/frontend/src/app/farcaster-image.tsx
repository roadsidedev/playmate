import { ImageResponse } from "next/og";

export const runtime = "edge";

export const alt = "Onchain Checkers - Play for Real Money";
export const size = {
  width: 1200,
  height: 800,
};

export const contentType = "image/png";

export default async function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          fontSize: 60,
          background: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          color: "white",
          fontFamily: "system-ui",
        }}
      >
        <div
          style={{
            display: "flex",
            fontSize: 80,
            fontWeight: "bold",
            marginBottom: 20,
          }}
        >
          🎯 Onchain Checkers
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 40,
            color: "#94a3b8",
            textAlign: "center",
            paddingLeft: 40,
            paddingRight: 40,
          }}
        >
          Skill-based Real-Money Checkers on Base
        </div>
        <div
          style={{
            display: "flex",
            marginTop: 40,
            fontSize: 30,
            padding: "15px 30px",
            background: "#3b82f6",
            borderRadius: 10,
          }}
        >
          Play Now →
        </div>
      </div>
    ),
    {
      ...size,
    },
  );
}
