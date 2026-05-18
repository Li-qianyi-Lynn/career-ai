'use client'

import {
  ChevronDown,
  Check,
  Flame,
  Send,
  ThumbsDown,
  ThumbsUp,
  User,
} from 'lucide-react'
import Image from 'next/image'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import PawPrints from './PawPrints'

const DETAILS_DELIMITER = '\n---DETAILS---\n'

interface Message {
  role: 'user' | 'assistant'
  content: string
  /** When set, show summary first and "More details" to expand */
  summary?: string
  expanded?: boolean
  /** Server-issued request ID, tying this message to its backend log/trace */
  requestId?: string
}

const WELCOME_MESSAGE =
  "Hi. I'm your Rise2gether career coach, here to help with anything about the program or your career journey. What's on your mind today?"

const SUGGESTED_PROMPTS = [
  'What is Rise2gether?',
  'How can I build executive presence?',
  'Tips for transitioning roles',
  'How to resolve conflicts at work',
]

interface MessageBubbleProps {
  message: Message
  index: number
  feedbackStatus: 'sending' | 'sent' | 'error' | undefined
  userQuery: string
  onExpand: (index: number) => void
  onFeedback: (
    requestId: string,
    rating: 'thumbs_up' | 'thumbs_down',
    query: string,
    responsePreview: string
  ) => void
}

const MessageBubble = memo(function MessageBubble({
  message,
  index,
  feedbackStatus,
  userQuery,
  onExpand,
  onFeedback,
}: MessageBubbleProps) {
  return (
    <div className={`message ${message.role}`}>
      <div className="message-avatar" aria-hidden>
        {message.role === 'user' ? (
          <User size={20} strokeWidth={2} />
        ) : (
          <Image
            src="/rise2gether-r2.png"
            alt=""
            width={42}
            height={42}
            className="message-avatar-img"
          />
        )}
      </div>
      <div className="message-content">
        {message.role === 'assistant' ? (
          <>
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                a: ({ node, ...props }) => (
                  <a {...props} target="_blank" rel="noopener noreferrer" />
                ),
              }}
            >
              {message.summary && !message.expanded
                ? message.summary
                : message.content}
            </ReactMarkdown>
            {message.summary && !message.expanded && (
              <button
                type="button"
                className="more-details-btn"
                onClick={() => onExpand(index)}
              >
                More details
                <ChevronDown size={16} strokeWidth={2} aria-hidden />
              </button>
            )}
            {message.requestId && message.content && (
              <div className="feedback-row">
                {feedbackStatus === 'sent' ? (
                  <span className="feedback-thanks">
                    <Check size={14} strokeWidth={2.4} aria-hidden />
                    Thanks for letting me know
                  </span>
                ) : feedbackStatus === 'error' ? (
                  <span className="feedback-error">
                    Couldn't save feedback. Try again in a moment.
                  </span>
                ) : (
                  <>
                    <span className="feedback-label">Was this helpful?</span>
                    <button
                      type="button"
                      className="feedback-btn"
                      disabled={feedbackStatus === 'sending'}
                      aria-label="Thumbs up"
                      onClick={() =>
                        onFeedback(
                          message.requestId!,
                          'thumbs_up',
                          userQuery,
                          message.content
                        )
                      }
                    >
                      <ThumbsUp size={14} strokeWidth={2} aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="feedback-btn"
                      disabled={feedbackStatus === 'sending'}
                      aria-label="Thumbs down"
                      onClick={() =>
                        onFeedback(
                          message.requestId!,
                          'thumbs_down',
                          userQuery,
                          message.content
                        )
                      }
                    >
                      <ThumbsDown size={14} strokeWidth={2} aria-hidden />
                    </button>
                  </>
                )}
              </div>
            )}
          </>
        ) : (
          message.content
        )}
      </div>
    </div>
  )
})

export default function ChatInterface() {
  const [messages, setMessages] = useState<Message[]>([
    { role: 'assistant', content: WELCOME_MESSAGE },
  ])
  const [input, setInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [feedbackByRequestId, setFeedbackByRequestId] = useState<
    Record<string, 'sending' | 'sent' | 'error'>
  >({})
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const stuckToBottomRef = useRef(true)
  const showPrompts = messages.length === 1 && !isLoading

  const submitFeedback = useCallback(
    async (
      requestId: string,
      rating: 'thumbs_up' | 'thumbs_down',
      query: string,
      responsePreview: string
    ) => {
      let shouldProceed = true
      setFeedbackByRequestId((prev) => {
        if (prev[requestId]) {
          shouldProceed = false
          return prev
        }
        return { ...prev, [requestId]: 'sending' }
      })
      if (!shouldProceed) return
      try {
        const res = await fetch('/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requestId,
            rating,
            query,
            responsePreview: responsePreview.slice(0, 200),
          }),
        })
        if (!res.ok) throw new Error(`feedback failed: ${res.status}`)
        setFeedbackByRequestId((prev) => ({ ...prev, [requestId]: 'sent' }))
      } catch (err) {
        console.error('feedback error', err)
        setFeedbackByRequestId((prev) => ({ ...prev, [requestId]: 'error' }))
      }
    },
    []
  )

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'auto' })
  }, [])

  const handleMessagesScroll = useCallback(() => {
    const c = messagesContainerRef.current
    if (!c) return
    stuckToBottomRef.current =
      c.scrollHeight - c.scrollTop - c.clientHeight < 80
  }, [])

  useEffect(() => {
    if (stuckToBottomRef.current) scrollToBottom()
  }, [messages, scrollToBottom])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!input.trim() || isLoading) return

    const userMessage = input.trim()
    setInput('')
    setMessages((prev) => [...prev, { role: 'user', content: userMessage }])
    setIsLoading(true)

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: userMessage,
          history: messages,
        }),
      })

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}))
        throw new Error(errData.error || 'Request failed')
      }

      const requestId = response.headers.get('X-Request-ID') ?? undefined

      const reader = response.body?.getReader()
      const decoder = new TextDecoder()
      if (!reader) throw new Error('No response body')

      let buffer = ''
      let fullText = ''

      // Add a placeholder assistant message that we'll update as we stream
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: '', summary: undefined, expanded: false, requestId },
      ])
      setIsLoading(false)

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          if (!line.trim()) continue
          try {
            const data = JSON.parse(line) as { text?: string; done?: boolean; error?: string }
            if (data.error) throw new Error(data.error)
            if (data.text) {
              fullText += data.text
              setMessages((prev) => {
                const next = [...prev]
                const last = next[next.length - 1]
                if (last?.role === 'assistant') {
                  const parts = fullText.split(DETAILS_DELIMITER)
                  const hasDetails = parts.length >= 2
                  const summary = hasDetails ? parts[0].trim() : undefined
                  next[next.length - 1] = {
                    ...last,
                    content: fullText,
                    ...(hasDetails && { summary }),
                  }
                }
                return next
              })
            }
            if (data.done) {
              const parts = fullText.split(DETAILS_DELIMITER)
              const hasDetails = parts.length >= 2
              const summary = hasDetails ? parts[0].trim() : undefined
              setMessages((prev) => {
                const next = [...prev]
                const last = next[next.length - 1]
                if (last?.role === 'assistant')
                  next[next.length - 1] = {
                    ...last,
                    content: fullText,
                    summary: hasDetails ? summary : undefined,
                  }
                return next
              })
            }
          } catch (parseErr) {
            if (parseErr instanceof SyntaxError) continue
            throw parseErr
          }
        }
      }
    } catch (error) {
      console.error('Error:', error)
      setIsLoading(false)
      setMessages((prev) => {
        const last = prev[prev.length - 1]
        if (last?.role === 'assistant' && last.content === '') {
          return [
            ...prev.slice(0, -1),
            {
              role: 'assistant',
              content:
                "Try sending that again in a moment. Something went wrong on my side, but I'm here whenever you're ready.",
            },
          ]
        }
        return [
          ...prev,
          {
            role: 'assistant',
            content:
              "Try sending that again in a moment. Something went wrong on my side, but I'm here whenever you're ready.",
          },
        ]
      })
    }
  }

  const handlePromptClick = (text: string) => {
    setInput(text)
  }

  const expandMessage = useCallback((index: number) => {
    setMessages((prev) =>
      prev.map((msg, i) =>
        i === index && msg.role === 'assistant' && msg.summary
          ? { ...msg, expanded: true }
          : msg
      )
    )
  }, [])

  return (
    <div className="chat-container">
      <div className="chat-header">
        <div className="header-icon-wrap">
          <Image
            src="/rise2gether-logo.png"
            alt="Rise2gether"
            width={44}
            height={44}
            priority
            className="header-logo"
          />
        </div>
        <h1>Rise2gether AI Career Coach</h1>
        <PawPrints />
      </div>

      <div
        className="messages-container"
        ref={messagesContainerRef}
        onScroll={handleMessagesScroll}
      >
        {messages.map((message, index) => {
          const feedbackStatus = message.requestId
            ? feedbackByRequestId[message.requestId]
            : undefined
          const priorUser = messages[index - 1]
          const userQuery =
            priorUser?.role === 'user' ? priorUser.content : ''
          return (
            <MessageBubble
              key={index}
              message={message}
              index={index}
              feedbackStatus={feedbackStatus}
              userQuery={userQuery}
              onExpand={expandMessage}
              onFeedback={submitFeedback}
            />
          )
        })}
        {showPrompts && (
          <div className="welcome-block">
            <p>Try asking something like:</p>
            <div className="prompt-chips">
              {SUGGESTED_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="prompt-chip"
                  onClick={() => handlePromptClick(prompt)}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}
        {isLoading && (
          <div className="message assistant">
            <div className="message-avatar" aria-hidden>
              <Image
                src="/rise2gether-r2.png"
                alt=""
                width={42}
                height={42}
                className="message-avatar-img"
              />
            </div>
            <div className="message-content">
              <div className="loading">
                <Flame
                  size={20}
                  strokeWidth={2}
                  className="thinking-flame"
                  aria-hidden
                />
                <span className="loading-text">Thinking</span>
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="input-container">
        <form onSubmit={handleSubmit} className="input-form">
          <div className="input-wrapper">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  handleSubmit(e)
                }
              }}
              placeholder="Ask anything about your career or Rise2gether"
              rows={1}
              disabled={isLoading}
              aria-label="Message"
            />
          </div>
          <button
            type="submit"
            disabled={isLoading || !input.trim()}
            className="send-button"
            aria-label="Send message"
          >
            <Send size={18} strokeWidth={2.2} aria-hidden />
            <span>Send</span>
          </button>
        </form>
      </div>
    </div>
  )
}