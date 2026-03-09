import {
  accountLogin,
  accountLogout,
  accountProfile,
  accountRegister,
  agentCreateTodo,
  createNewSession,
  createTag,
  createTodo,
  deleteTag,
  deleteTodo,
  getSessionHistory,
  getUsageStats,
  listAgentSessions,
  listTags,
  listTodos,
  resendVerification,
  updateTodo,
} from './generated/sdk.gen'
import type {
  AccountLogin,
  AccountProfileResponse,
  AccountRegister,
  AgentCreateTodoResponse,
  AgentTodoRequest,
  CreateNewSessionResponse,
  CreateTagResponse,
  CreateTodoResponse,
  DeleteTagResponse,
  DeleteTodoResponse,
  GetSessionHistoryResponse,
  GetUsageStatsResponse,
  Importance,
  ListAgentSessionsResponse,
  ListTagsResponse,
  ListTodosResponse,
  OAuth2Login,
  ResendVerificationResponse,
  TagCreate,
  TodoCreate,
  UpdateTodoResponse,
  User,
} from './generated/types.gen'
import { formDataBodySerializer } from './generated/client'
import { client } from './generated/client.gen'

export type ApiResult<T> =
  | { ok: true; data: T; status: number }
  | { ok: false; error: string; status?: number }

const DEV_USER_ID_HEADER = 'X-Dev-User-Id'
const DEV_USER_ID = import.meta.env.VITE_DEV_USER_ID?.trim()

if (import.meta.env.DEV && DEV_USER_ID) {
  client.interceptors.request.use((request) => {
    const headers = new Headers(request.headers)
    headers.set(DEV_USER_ID_HEADER, DEV_USER_ID)
    return new Request(request, { headers })
  })
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const formatError = (error: unknown): string => {
  if (!error) {
    return '请求失败，请稍后再试。'
  }

  if (typeof error === 'string') {
    return error
  }

  if (isRecord(error)) {
    const detail = error.detail
    if (typeof detail === 'string') {
      return detail
    }
    if (Array.isArray(detail)) {
      const first = detail[0]
      if (typeof first === 'string') {
        return first
      }
    }

    const message = error.message
    if (typeof message === 'string') {
      return message
    }
  }

  return '请求失败，请稍后再试。'
}

const toResult = async <T>(
  promise: Promise<{ data?: unknown; response?: Response; error?: unknown }>,
): Promise<ApiResult<T>> => {
  const result = await promise

  if ('error' in result && result.error) {
    return {
      ok: false,
      error: formatError(result.error),
      status: result.response?.status,
    }
  }

  return {
    ok: true,
    data: result.data as T,
    status: result.response?.status ?? 0,
  }
}

type AgentTodoRequestWithTimezone = AgentTodoRequest & {
  timezone?: string
}

export type CalendarProvider = 'google' | 'caldav' | 'ics'
export type CalendarSyncMode = 'pull' | 'push' | 'both'
export type CalendarConnectionSyncMode = 'two_way' | 'pull_only' | 'push_only'

export type CalendarConnection = {
  id: string
  provider: CalendarProvider
  display_name: string
  calendar_id: string
  status: string
  sync_mode: CalendarConnectionSyncMode
  is_default: boolean
  is_active: boolean
  last_synced_at: string | null
  last_pull_at: string | null
  last_push_at: string | null
  last_error: string | null
  created_at: string
  updated_at: string
}

export type CalendarConnectionCreatePayload = {
  provider: CalendarProvider
  display_name: string
  calendar_id?: string
  sync_mode?: CalendarConnectionSyncMode
  is_default?: boolean
  credentials?: Record<string, unknown>
}

export type CalendarSyncPayload = {
  mode?: CalendarSyncMode
  start_time?: string
  end_time?: string
}

export type CalendarSyncResult = {
  status: string
  mode: CalendarSyncMode
  pulled_inserted: number
  pulled_updated: number
  pulled_deleted: number
  pushed_inserted: number
  pushed_updated: number
  pushed_deleted: number
  message?: string | null
}

export type CalendarEvent = {
  id: string
  connection_id: string
  linked_todo_id: string | null
  provider: CalendarProvider
  remote_event_id: string
  title: string
  description: string | null
  start_time: string
  end_time: string
  all_day: boolean
  status: string
  source_timezone: string | null
  remote_updated_at: string | null
}

export type CalendarEventsResponse = {
  items: CalendarEvent[]
  total: number
}

export type GoogleAuthorizeResponse = {
  authorize_url: string
}

export type RagDocumentStatus =
  | 'queued'
  | 'indexing'
  | 'ready'
  | 'failed'
  | 'deleted'

export type RagDocumentModel = {
  id: string
  display_name: string
  original_filename: string
  mime_type: string
  size_bytes: number
  status: RagDocumentStatus
  error_message: string | null
  indexed_at: string | null
  created_at: string
  updated_at: string
}

export type RagUploadQueuedResponse = {
  status: 'queued'
  document_id: string
  queued_at: string
}

export type RagDeleteQueuedResponse = {
  status: 'queued_for_rebuild'
  document_id: string
  queued_at: string
}

export type RagQueryRequest = {
  question: string
  document_id?: string
  top_k?: number
}

export type RagQuerySource = {
  document_id: string | null
  file_name: string | null
  chunk_id: string | null
  score: number | null
  excerpt: string
}

export type RagQueryResponse = {
  status: 'success'
  answer: string
  sources: RagQuerySource[]
  used_document_ids: string[]
}

export const api = {
  login: (payload: AccountLogin) =>
    toResult<OAuth2Login>(
      accountLogin({ body: payload, responseStyle: 'fields' }),
    ),
  logout: () => toResult(accountLogout({ responseStyle: 'fields' })),
  profile: () =>
    toResult<AccountProfileResponse>(
      accountProfile({ responseStyle: 'fields' }),
    ),
  register: (payload: AccountRegister) =>
    toResult<User>(
      accountRegister({ body: payload, responseStyle: 'fields' }),
    ),
  resendVerification: (email: string) =>
    toResult<ResendVerificationResponse>(
      resendVerification({
        query: { email },
        responseStyle: 'fields',
      }),
    ),
  listTodos: (query?: {
    searchString?: string
    pageSize?: number
    start_time_from?: string
    start_time_to?: string
    end_time_from?: string
    end_time_to?: string
    include_series_items?: boolean
  }) =>
    toResult<ListTodosResponse>(
      listTodos({
        query: query as Record<string, unknown> | undefined,
        responseStyle: 'fields',
      }),
    ),
  createTodo: (payload: TodoCreate) =>
    toResult<CreateTodoResponse>(
      createTodo({ body: payload, responseStyle: 'fields' }),
    ),
  updateTodo: (todoId: string, payload: TodoCreate) =>
    toResult<UpdateTodoResponse>(
      updateTodo({
        path: { todo_id: todoId },
        body: payload,
        responseStyle: 'fields',
      }),
    ),
  deleteTodo: (todoId: string) =>
    toResult<DeleteTodoResponse>(
      deleteTodo({
        path: { todo_id: todoId },
        responseStyle: 'fields',
      }),
    ),
  listTags: () =>
    toResult<ListTagsResponse>(listTags({ responseStyle: 'fields' })),
  createTag: (payload: TagCreate) =>
    toResult<CreateTagResponse>(
      createTag({ body: payload, responseStyle: 'fields' }),
    ),
  deleteTag: (tagId: string) =>
    toResult<DeleteTagResponse>(
      deleteTag({
        path: { tag_id: tagId },
        responseStyle: 'fields',
      }),
    ),
  agentCreate: (payload: AgentTodoRequestWithTimezone) =>
    toResult<AgentCreateTodoResponse>(
      agentCreateTodo({ body: payload, responseStyle: 'fields' }),
    ),
  agentCreateStream: (
    payload: AgentTodoRequestWithTimezone,
    options?: {
      onEvent?: (event: { event?: string; data: unknown }) => void
      onError?: (error: unknown) => void
      signal?: AbortSignal
    },
  ) =>
    client.sse.post({
      security: [{ scheme: 'bearer', type: 'http' }],
      url: '/api/todos/agent-create/stream',
      body: payload,
      headers: { 'Content-Type': 'application/json' },
      onSseEvent: options?.onEvent,
      onSseError: options?.onError,
      signal: options?.signal,
    }),
  listAgentSessions: () =>
    toResult<ListAgentSessionsResponse>(
      listAgentSessions({ responseStyle: 'fields' }),
    ),
  createAgentSession: () =>
    toResult<CreateNewSessionResponse>(
      createNewSession({ responseStyle: 'fields' }),
    ),
  getSessionHistory: (sessionId: string, limit = 20) =>
    toResult<GetSessionHistoryResponse>(
      getSessionHistory({
        path: { session_id: sessionId },
        query: { limit },
        responseStyle: 'fields',
      }),
    ),
  getUsageStats: () =>
    toResult<GetUsageStatsResponse>(
      getUsageStats({ responseStyle: 'fields' }),
    ),
  uploadRagDocument: (file: File, displayName?: string) =>
    toResult<RagUploadQueuedResponse>(
      client.post({
        url: '/api/rag/documents/upload',
        body: {
          file,
          display_name: displayName,
        },
        bodySerializer: formDataBodySerializer.bodySerializer,
        headers: {
          'Content-Type': null,
        },
        responseStyle: 'fields',
      }),
    ),
  listRagDocuments: (status?: RagDocumentStatus) =>
    toResult<RagDocumentModel[]>(
      client.get({
        url: '/api/rag/documents',
        query: status ? { status } : undefined,
        responseStyle: 'fields',
      }),
    ),
  deleteRagDocument: (documentId: string) =>
    toResult<RagDeleteQueuedResponse>(
      client.delete({
        url: `/api/rag/documents/${documentId}`,
        responseStyle: 'fields',
      }),
    ),
  queryRag: (payload: RagQueryRequest) =>
    toResult<RagQueryResponse>(
      client.post({
        url: '/api/rag/query',
        body: payload,
        responseStyle: 'fields',
      }),
    ),
  listCalendarConnections: () =>
    toResult<CalendarConnection[]>(
      client.get({
        url: '/api/calendar/connections',
        responseStyle: 'fields',
      }),
    ),
  createCalendarConnection: (payload: CalendarConnectionCreatePayload) =>
    toResult<CalendarConnection>(
      client.post({
        url: '/api/calendar/connections',
        body: payload,
        responseStyle: 'fields',
      }),
    ),
  syncCalendarConnection: (
    connectionId: string,
    payload: CalendarSyncPayload = { mode: 'both' },
  ) =>
    toResult<CalendarSyncResult>(
      client.post({
        url: `/api/calendar/connections/${connectionId}/sync`,
        body: payload,
        responseStyle: 'fields',
      }),
    ),
  listCalendarEvents: (query?: { start_time?: string; end_time?: string }) =>
    toResult<CalendarEventsResponse>(
      client.get({
        url: '/api/calendar/events',
        query: query as Record<string, unknown> | undefined,
        responseStyle: 'fields',
      }),
    ),
  getGoogleAuthorizeUrl: (connectionId: string) =>
    toResult<GoogleAuthorizeResponse>(
      client.get({
        url: '/api/calendar/providers/google/authorize',
        query: { connection_id: connectionId },
        responseStyle: 'fields',
      }),
    ),
}

export const importanceOptions: Array<{ label: string; value: Importance }> = [
  { label: '不重要', value: 'none' },
  { label: '较低', value: 'low' },
  { label: '中等', value: 'medium' },
  { label: '高', value: 'high' },
]
