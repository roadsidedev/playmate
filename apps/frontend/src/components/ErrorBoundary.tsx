"use client";

import React, { Component, ReactNode } from "react";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: React.ErrorInfo | null;
}

/**
 * Error Boundary component to catch React component errors
 * Prevents the entire app from crashing when a component throws an error
 */
export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    // Update state so the next render will show the fallback UI
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    // Log error details for debugging
    console.error("ErrorBoundary caught an error:", error, errorInfo);

    this.setState({
      error,
      errorInfo,
    });

    // You can also log to an error reporting service here
    // Example: logErrorToService(error, errorInfo);
  }

  handleReset = (): void => {
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
    });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      // Custom fallback UI
      if (this.props.fallback) {
        return this.props.fallback;
      }

      // Default fallback UI
      return (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            minHeight: "100vh",
            padding: "20px",
            background: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
            color: "white",
            fontFamily: "system-ui, -apple-system, sans-serif",
          }}
        >
          <div
            style={{
              maxWidth: "600px",
              textAlign: "center",
              background: "rgba(255, 255, 255, 0.05)",
              backdropFilter: "blur(10px)",
              borderRadius: "16px",
              padding: "40px",
              border: "1px solid rgba(255, 255, 255, 0.1)",
            }}
          >
            <div style={{ fontSize: "48px", marginBottom: "20px" }}>⚠️</div>
            <h1
              style={{
                fontSize: "24px",
                marginBottom: "16px",
                fontWeight: "600",
              }}
            >
              Oops! Something went wrong
            </h1>
            <p style={{ fontSize: "16px", marginBottom: "24px", opacity: 0.8 }}>
              We encountered an unexpected error. Don&apos;t worry, your game
              data is safe.
            </p>

            {process.env.NODE_ENV === "development" && this.state.error && (
              <details
                style={{
                  marginBottom: "24px",
                  textAlign: "left",
                  background: "rgba(0, 0, 0, 0.3)",
                  padding: "16px",
                  borderRadius: "8px",
                  fontSize: "14px",
                  fontFamily: "monospace",
                }}
              >
                <summary
                  style={{
                    cursor: "pointer",
                    marginBottom: "8px",
                    fontWeight: "600",
                  }}
                >
                  Error Details (Development Only)
                </summary>
                <p style={{ marginBottom: "8px", color: "#ff6b6b" }}>
                  {this.state.error.toString()}
                </p>
                {this.state.errorInfo && (
                  <pre
                    style={{
                      whiteSpace: "pre-wrap",
                      wordWrap: "break-word",
                      fontSize: "12px",
                      opacity: 0.7,
                    }}
                  >
                    {this.state.errorInfo.componentStack}
                  </pre>
                )}
              </details>
            )}

            <button
              onClick={this.handleReset}
              style={{
                padding: "12px 24px",
                fontSize: "16px",
                fontWeight: "600",
                color: "white",
                background: "#3b82f6",
                border: "none",
                borderRadius: "8px",
                cursor: "pointer",
                transition: "all 0.2s",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "#2563eb";
                e.currentTarget.style.transform = "translateY(-2px)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "#3b82f6";
                e.currentTarget.style.transform = "translateY(0)";
              }}
            >
              Try Again
            </button>

            <div style={{ marginTop: "16px", fontSize: "14px", opacity: 0.6 }}>
              or{" "}
              <a
                href="/"
                style={{
                  color: "#60a5fa",
                  textDecoration: "none",
                  fontWeight: "600",
                }}
              >
                return to home
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
