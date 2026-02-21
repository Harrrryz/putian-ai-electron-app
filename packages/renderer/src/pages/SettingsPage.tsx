import { Button, Card } from '@heroui/react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import PageHeader from '../components/PageHeader'
import type { User } from '../api/generated/types.gen'
import {
  api,
  type CalendarConnection,
  type CalendarConnectionSyncMode,
  type CalendarProvider,
  type CalendarSyncMode,
} from '../api/service'

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8089'

type SettingsPageProps = {
  user: User
  onLogout: () => void
}

const formatDateInput = (date: Date): string => {
  const year = date.getFullYear()
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  const hours = `${date.getHours()}`.padStart(2, '0')
  const minutes = `${date.getMinutes()}`.padStart(2, '0')
  return `${year}-${month}-${day}T${hours}:${minutes}`
}

const toIsoValue = (value: string): string | undefined => {
  const trimmed = value.trim()
  if (!trimmed) {
    return undefined
  }

  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) {
    return undefined
  }
  return parsed.toISOString()
}

const credentialExamples: Record<CalendarProvider, string> = {
  google: '',
  caldav: JSON.stringify(
    {
      url: 'https://caldav.icloud.com',
      username: 'your-apple-id@example.com',
      password: 'app-specific-password',
    },
    null,
    2,
  ),
  ics: JSON.stringify(
    {
      ics_url: 'https://example.com/calendar.ics',
    },
    null,
    2,
  ),
}

const SettingsPage = ({ user, onLogout }: SettingsPageProps) => {
  const [provider, setProvider] = useState<CalendarProvider>('google')
  const [displayName, setDisplayName] = useState('我的日历连接')
  const [calendarId, setCalendarId] = useState('primary')
  const [connectionSyncMode, setConnectionSyncMode] = useState<CalendarConnectionSyncMode>('two_way')
  const [credentialsInput, setCredentialsInput] = useState('')
  const [syncMode, setSyncMode] = useState<CalendarSyncMode>('both')
  const [selectedConnectionId, setSelectedConnectionId] = useState('')
  const [startTimeInput, setStartTimeInput] = useState(
    formatDateInput(new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)),
  )
  const [endTimeInput, setEndTimeInput] = useState(
    formatDateInput(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)),
  )
  const [connections, setConnections] = useState<CalendarConnection[]>([])
  const [eventsPreview, setEventsPreview] = useState<
    Array<{
      id: string
      provider: string
      title: string
      start_time: string
      end_time: string
      status: string
      linked_todo_id: string | null
    }>
  >([])
  const [eventsTotal, setEventsTotal] = useState(0)
  const [googleAuthorizeUrl, setGoogleAuthorizeUrl] = useState<string | null>(null)
  const [latestResponse, setLatestResponse] = useState('暂无')
  const [experimentLoading, setExperimentLoading] = useState(false)
  const [experimentError, setExperimentError] = useState<string | null>(null)

  const selectedConnection = useMemo(
    () => connections.find((connection) => connection.id === selectedConnectionId) ?? null,
    [connections, selectedConnectionId],
  )

  const handleLogout = async () => {
    await api.logout()
    onLogout()
  }

  const runWithLoading = useCallback(
    async (fn: () => Promise<void>) => {
      setExperimentLoading(true)
      setExperimentError(null)
      try {
        await fn()
      } finally {
        setExperimentLoading(false)
      }
    },
    [],
  )

  const refreshConnections = useCallback(async () => {
    await runWithLoading(async () => {
      const response = await api.listCalendarConnections()
      if (!response.ok) {
        setExperimentError(response.error)
        return
      }

      const nextConnections = response.data ?? []
      setConnections(nextConnections)
      setLatestResponse(JSON.stringify(nextConnections, null, 2))
      setSelectedConnectionId((current) => {
        if (current && nextConnections.some((connection) => connection.id === current)) {
          return current
        }
        return nextConnections[0]?.id ?? ''
      })
    })
  }, [runWithLoading])

  useEffect(() => {
    void refreshConnections()
  }, [refreshConnections])

  const parseCredentials = (): { value?: Record<string, unknown>; error?: string } => {
    const trimmed = credentialsInput.trim()
    if (!trimmed) {
      return {}
    }

    try {
      const parsed = JSON.parse(trimmed) as unknown
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        return { error: 'credentials 需要是 JSON 对象。' }
      }
      return { value: parsed as Record<string, unknown> }
    } catch {
      return { error: 'credentials 不是合法 JSON。' }
    }
  }

  const buildRangePayload = (): { start_time?: string; end_time?: string; error?: string } => {
    const startIso = toIsoValue(startTimeInput)
    const endIso = toIsoValue(endTimeInput)

    if (startTimeInput.trim() && !startIso) {
      return { error: '开始时间格式无效，请使用 datetime-local。' }
    }

    if (endTimeInput.trim() && !endIso) {
      return { error: '结束时间格式无效，请使用 datetime-local。' }
    }

    return { start_time: startIso, end_time: endIso }
  }

  const handleCreateConnection = async () => {
    const name = displayName.trim()
    if (!name) {
      setExperimentError('display_name 不能为空。')
      return
    }

    const credentials = parseCredentials()
    if (credentials.error) {
      setExperimentError(credentials.error)
      return
    }

    await runWithLoading(async () => {
      const response = await api.createCalendarConnection({
        provider,
        display_name: name,
        calendar_id: calendarId.trim() || 'primary',
        sync_mode: connectionSyncMode,
        is_default: true,
        credentials: credentials.value,
      })

      if (!response.ok) {
        setExperimentError(response.error)
        return
      }

      setSelectedConnectionId(response.data.id)
      setGoogleAuthorizeUrl(null)
      setLatestResponse(JSON.stringify(response.data, null, 2))
      setConnections((previous) => {
        const others = previous.filter((item) => item.id !== response.data.id)
        return [response.data, ...others]
      })
    })
  }

  const handleGoogleAuthorize = async () => {
    if (!selectedConnectionId) {
      setExperimentError('请先选择连接。')
      return
    }

    await runWithLoading(async () => {
      const response = await api.getGoogleAuthorizeUrl(selectedConnectionId)
      if (!response.ok) {
        setExperimentError(response.error)
        return
      }

      setGoogleAuthorizeUrl(response.data.authorize_url)
      setLatestResponse(JSON.stringify(response.data, null, 2))
    })
  }

  const handleSyncConnection = async () => {
    if (!selectedConnectionId) {
      setExperimentError('请先选择连接。')
      return
    }

    const range = buildRangePayload()
    if (range.error) {
      setExperimentError(range.error)
      return
    }

    await runWithLoading(async () => {
      const response = await api.syncCalendarConnection(selectedConnectionId, {
        mode: syncMode,
        start_time: range.start_time,
        end_time: range.end_time,
      })
      if (!response.ok) {
        setExperimentError(response.error)
        return
      }

      setLatestResponse(JSON.stringify(response.data, null, 2))
      await refreshConnections()
    })
  }

  const handleLoadEvents = async () => {
    const range = buildRangePayload()
    if (range.error) {
      setExperimentError(range.error)
      return
    }

    await runWithLoading(async () => {
      const response = await api.listCalendarEvents({
        start_time: range.start_time,
        end_time: range.end_time,
      })
      if (!response.ok) {
        setExperimentError(response.error)
        return
      }

      setEventsTotal(response.data.total ?? 0)
      setEventsPreview(
        (response.data.items ?? []).slice(0, 20).map((event) => ({
          id: event.id,
          provider: event.provider,
          title: event.title,
          start_time: event.start_time,
          end_time: event.end_time,
          status: event.status,
          linked_todo_id: event.linked_todo_id,
        })),
      )
      setLatestResponse(JSON.stringify(response.data, null, 2))
    })
  }

  const handleCopyAuthorizeUrl = async () => {
    if (!googleAuthorizeUrl) {
      return
    }

    try {
      await navigator.clipboard.writeText(googleAuthorizeUrl)
    } catch {
      setExperimentError('复制失败，请手动复制授权链接。')
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="设置" description="账户、环境与系统信息。" />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="app-surface app-card rounded-lg">
          <Card.Header>
            <p className="text-lg font-semibold text-[var(--ink-strong)]">
              账户信息
            </p>
          </Card.Header>
          <Card.Content className="app-card-body space-y-2 text-sm text-[var(--ink-soft)]">
            <p>
              <span className="font-semibold text-[var(--ink-strong)]">邮箱：</span>
              {user.email}
            </p>
            <p>
              <span className="font-semibold text-[var(--ink-strong)]">姓名：</span>
              {user.name || '未设置'}
            </p>
            <p>
              <span className="font-semibold text-[var(--ink-strong)]">状态：</span>
              {user.is_verified ? '已验证' : '未验证'}
            </p>
            <Button variant="ghost" className="app-btn app-btn-ghost" onPress={handleLogout}>
              退出登录
            </Button>
          </Card.Content>
        </Card>

        <Card className="app-surface app-card rounded-lg">
          <Card.Header>
            <p className="text-lg font-semibold text-[var(--ink-strong)]">
              连接配置
            </p>
          </Card.Header>
          <Card.Content className="app-card-body space-y-2 text-sm text-[var(--ink-soft)]">
            <p>
              <span className="font-semibold text-[var(--ink-strong)]">API：</span>
              {BASE_URL}
            </p>
            <p>如需切换环境，请修改 VITE_API_BASE_URL 并重启应用。</p>
          </Card.Content>
        </Card>
      </div>

      <Card className="app-surface app-card rounded-lg">
        <Card.Header>
          <div>
            <p className="text-lg font-semibold text-[var(--ink-strong)]">
              日历同步最小联调实验
            </p>
            <p className="text-xs text-[var(--ink-soft)]">
              用于验证后端 `/api/calendar` 是否可用：创建连接、同步、查询事件。
            </p>
          </div>
        </Card.Header>
        <Card.Content className="app-card-body space-y-4 text-sm text-[var(--ink-soft)]">
          <div className="grid gap-3 lg:grid-cols-2">
            <label className="space-y-1">
              <span className="app-label block text-[var(--ink-soft)]">Provider</span>
              <select
                className="app-input"
                value={provider}
                onChange={(event) => setProvider(event.target.value as CalendarProvider)}
              >
                <option value="google">google</option>
                <option value="caldav">caldav</option>
                <option value="ics">ics</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="app-label block text-[var(--ink-soft)]">display_name</span>
              <input
                className="app-input"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="我的日历连接"
              />
            </label>
            <label className="space-y-1">
              <span className="app-label block text-[var(--ink-soft)]">calendar_id</span>
              <input
                className="app-input"
                value={calendarId}
                onChange={(event) => setCalendarId(event.target.value)}
                placeholder="primary"
              />
            </label>
            <label className="space-y-1">
              <span className="app-label block text-[var(--ink-soft)]">sync_mode</span>
              <select
                className="app-input"
                value={connectionSyncMode}
                onChange={(event) => setConnectionSyncMode(event.target.value as CalendarConnectionSyncMode)}
              >
                <option value="two_way">two_way</option>
                <option value="pull_only">pull_only</option>
                <option value="push_only">push_only</option>
              </select>
            </label>
          </div>

          <div className="space-y-2">
            <p className="app-label text-[var(--ink-soft)]">
              credentials（JSON，可空；Google 通常留空，CalDAV/ICS 需填写）
            </p>
            <textarea
              className="app-input app-textarea"
              value={credentialsInput}
              onChange={(event) => setCredentialsInput(event.target.value)}
              placeholder='{"url":"...","username":"...","password":"..."}'
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="ghost"
                className="app-btn app-btn-ghost"
                onPress={() => setCredentialsInput(credentialExamples[provider])}
              >
                填充 {provider} 示例
              </Button>
              <Button
                variant="secondary"
                className="app-btn"
                onPress={handleCreateConnection}
                isDisabled={experimentLoading}
              >
                创建连接
              </Button>
              <Button
                variant="secondary"
                className="app-btn"
                onPress={refreshConnections}
                isDisabled={experimentLoading}
              >
                刷新连接列表
              </Button>
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <label className="space-y-1">
              <span className="app-label block text-[var(--ink-soft)]">选择连接</span>
              <select
                className="app-input"
                value={selectedConnectionId}
                onChange={(event) => setSelectedConnectionId(event.target.value)}
              >
                <option value="">请选择</option>
                {connections.map((connection) => (
                  <option key={connection.id} value={connection.id}>
                    {connection.display_name} ({connection.provider}) [{connection.status}]
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="app-label block text-[var(--ink-soft)]">同步模式</span>
              <select
                className="app-input"
                value={syncMode}
                onChange={(event) => setSyncMode(event.target.value as CalendarSyncMode)}
              >
                <option value="both">both</option>
                <option value="pull">pull</option>
                <option value="push">push</option>
              </select>
            </label>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <label className="space-y-1">
              <span className="app-label block text-[var(--ink-soft)]">start_time</span>
              <input
                className="app-input"
                type="datetime-local"
                value={startTimeInput}
                onChange={(event) => setStartTimeInput(event.target.value)}
              />
            </label>
            <label className="space-y-1">
              <span className="app-label block text-[var(--ink-soft)]">end_time</span>
              <input
                className="app-input"
                type="datetime-local"
                value={endTimeInput}
                onChange={(event) => setEndTimeInput(event.target.value)}
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              className="app-btn"
              onPress={handleSyncConnection}
              isDisabled={experimentLoading}
            >
              手动同步
            </Button>
            <Button
              variant="secondary"
              className="app-btn"
              onPress={handleLoadEvents}
              isDisabled={experimentLoading}
            >
              查询事件
            </Button>
            <Button
              variant="secondary"
              className="app-btn"
              onPress={handleGoogleAuthorize}
              isDisabled={experimentLoading || selectedConnection?.provider !== 'google'}
            >
              获取 Google 授权链接
            </Button>
            {experimentLoading ? <span className="text-xs">请求中...</span> : null}
          </div>

          {selectedConnection ? (
            <div className="rounded-md border border-[var(--surface-border)] bg-[var(--surface-muted)] px-3 py-2 text-xs">
              <p>
                当前连接：{selectedConnection.display_name} ({selectedConnection.provider}) /
                status={selectedConnection.status}
              </p>
              {selectedConnection.last_error ? (
                <p className="text-red-600">last_error: {selectedConnection.last_error}</p>
              ) : null}
            </div>
          ) : null}

          {googleAuthorizeUrl ? (
            <div className="space-y-2 rounded-md border border-[var(--surface-border)] bg-[var(--surface-muted)] px-3 py-2">
              <p className="text-xs text-[var(--ink-soft)]">
                请复制链接到系统浏览器完成授权，回调成功后再点击“手动同步”。
              </p>
              <textarea
                className="app-input app-textarea"
                value={googleAuthorizeUrl}
                readOnly
              />
              <Button
                variant="ghost"
                className="app-btn app-btn-ghost"
                onPress={handleCopyAuthorizeUrl}
              >
                复制授权链接
              </Button>
            </div>
          ) : null}

          {experimentError ? (
            <div className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
              {experimentError}
            </div>
          ) : null}

          <div className="space-y-2">
            <p className="app-label text-[var(--ink-soft)]">最近一次 API 响应（原始 JSON）</p>
            <pre className="max-h-64 overflow-auto rounded-md bg-[var(--surface-muted)] p-3 text-xs text-[var(--ink-soft)]">
              {latestResponse}
            </pre>
          </div>

          <div className="space-y-2">
            <p className="app-label text-[var(--ink-soft)]">
              事件预览（最多展示 20 条，当前总数：{eventsTotal}）
            </p>
            <div className="max-h-56 overflow-auto rounded-md border border-[var(--surface-border)] bg-[var(--surface-muted)] px-3 py-2">
              {eventsPreview.length === 0 ? (
                <p className="text-xs text-[var(--ink-soft)]">暂无事件，先执行同步后再查询。</p>
              ) : (
                <div className="space-y-2">
                  {eventsPreview.map((event) => (
                    <div key={event.id} className="rounded border border-[var(--surface-border)] px-2 py-1 text-xs">
                      <p className="font-semibold text-[var(--ink-strong)]">{event.title}</p>
                      <p>
                        {event.start_time} ~ {event.end_time}
                      </p>
                      <p>
                        provider={event.provider} status={event.status} linked_todo_id=
                        {event.linked_todo_id ?? 'null'}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Card.Content>
      </Card>
    </div>
  )
}

export default SettingsPage
