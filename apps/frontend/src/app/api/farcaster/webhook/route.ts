import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    
    // Log webhook events for debugging
    console.log('Farcaster webhook event:', body);
    
    // Handle different webhook event types
    // You can add specific handling here based on the event type
    
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Farcaster webhook error:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ 
    message: 'Farcaster webhook endpoint',
    status: 'active' 
  });
}
