import { NextRequest, NextResponse } from 'next/server';

const BACKEND_API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const API_KEY = process.env.API_KEY;
const BACKEND_TIMEOUT_MS = 10000;

export async function POST(request: NextRequest) {
  try {
    if (!API_KEY) {
      return NextResponse.json(
        { success: false, error: { message: 'Settlement service not configured' } },
        { status: 503 }
      );
    }

    const body = await request.json();
    const { backendGameId, outcome } = body;

    if (!backendGameId || !outcome) {
      return NextResponse.json(
        { success: false, error: { message: 'Missing required fields: backendGameId, outcome' } },
        { status: 400 }
      );
    }

    const validOutcomes = ['host', 'opponent', 'draw'];
    if (!validOutcomes.includes(outcome)) {
      return NextResponse.json(
        { success: false, error: { message: "outcome must be 'host', 'opponent', or 'draw'" } },
        { status: 400 }
      );
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), BACKEND_TIMEOUT_MS);

    let backendResponse: Response;
    try {
      backendResponse = await fetch(`${BACKEND_API_URL}/api/games/${backendGameId}/sign-result`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': API_KEY,
        },
        body: JSON.stringify({ outcome }),
        signal: controller.signal,
      });
    } catch (fetchError: any) {
      clearTimeout(timeoutId);
      const message = fetchError?.code === 'ECONNREFUSED'
        ? 'Settlement service is currently unavailable — please try again later'
        : fetchError?.code === 'ETIMEDOUT' || fetchError?.name === 'AbortError'
          ? 'Settlement service timed out — please try again'
          : 'Failed to connect to settlement service';
      return NextResponse.json(
        { success: false, error: { message } },
        { status: 503 }
      );
    }

    clearTimeout(timeoutId);

    if (!backendResponse.ok) {
      const errorData = await backendResponse.json().catch(() => ({}));
      return NextResponse.json(
        { success: false, error: errorData.error || { message: `Backend error: ${backendResponse.statusText}` } },
        { status: backendResponse.status }
      );
    }

    const data = await backendResponse.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error('Game settlement proxy error:', error);
    return NextResponse.json(
      { success: false, error: { message: 'Failed to proxy settlement request' } },
      { status: 500 }
    );
  }
}