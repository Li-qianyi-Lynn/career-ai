const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:8080'

export async function POST(request: Request) {
  const body = await request.json()

  const backendResponse = await fetch(`${BACKEND_URL}/api/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(body),
  })

  if (!backendResponse.ok || !backendResponse.body) {
    const text = await backendResponse.text().catch(() => '{"error":"Backend unavailable"}')
    return new Response(text, {
      status: backendResponse.status,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  return new Response(backendResponse.body, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
