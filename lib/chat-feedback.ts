/** Rating value for a single piece of chat feedback */
export type ChatFeedbackRating = 'thumbs_up' | 'thumbs_down'

export const CHAT_FEEDBACK_RATINGS: ChatFeedbackRating[] = [
  'thumbs_up',
  'thumbs_down',
]

export interface ChatFeedback {
  id: string
  requestId: string
  rating: ChatFeedbackRating
  query: string
  responsePreview?: string
  comment?: string
  createdAt: string
}
