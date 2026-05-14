import {
  CHAT_FEEDBACK_RATINGS,
  ChatFeedback,
  ChatFeedbackRating,
} from '@/lib/chat-feedback'
import { getSupabaseAdmin } from '@/lib/supabase-server'
import { NextRequest, NextResponse } from 'next/server'

const TABLE = 'chat_feedback'

function rowToFeedback(row: {
  id: string
  request_id: string
  rating: string
  query: string
  response_preview: string | null
  comment: string | null
  created_at: string
}): ChatFeedback {
  return {
    id: row.id,
    requestId: row.request_id,
    rating: row.rating as ChatFeedbackRating,
    query: row.query,
    responsePreview: row.response_preview ?? undefined,
    comment: row.comment ?? undefined,
    createdAt: row.created_at,
  }
}

/** POST: record a thumbs up/down rating for a chat response */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { requestId, rating, query, responsePreview, comment } = body

    if (
      !requestId ||
      typeof requestId !== 'string' ||
      !requestId.trim()
    ) {
      return NextResponse.json(
        { error: 'Missing requestId' },
        { status: 400 }
      )
    }
    if (!CHAT_FEEDBACK_RATINGS.includes(rating)) {
      return NextResponse.json(
        { error: 'Invalid rating' },
        { status: 400 }
      )
    }
    if (!query || typeof query !== 'string' || !query.trim()) {
      return NextResponse.json(
        { error: 'Missing query' },
        { status: 400 }
      )
    }

    const row = {
      request_id: requestId.trim().slice(0, 64),
      rating,
      query: query.trim().slice(0, 2000),
      response_preview:
        typeof responsePreview === 'string'
          ? responsePreview.trim().slice(0, 500)
          : null,
      comment:
        typeof comment === 'string' && comment.trim()
          ? comment.trim().slice(0, 2000)
          : null,
    }

    const supabase = getSupabaseAdmin()
    const { data, error } = await supabase
      .from(TABLE)
      .insert(row)
      .select(
        'id, request_id, rating, query, response_preview, comment, created_at'
      )
      .single()

    if (error) throw error

    console.log(
      JSON.stringify({
        event: 'chat_feedback',
        requestId: row.request_id,
        rating: row.rating,
        hasComment: row.comment !== null,
        timestamp: new Date().toISOString(),
      })
    )

    return NextResponse.json(rowToFeedback(data))
  } catch (e) {
    console.error('feedback POST', e)
    return NextResponse.json(
      { error: 'Failed to save feedback' },
      { status: 500 }
    )
  }
}
