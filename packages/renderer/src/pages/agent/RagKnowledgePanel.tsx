import {
  Button,
  Card,
  Label,
  Spinner,
  TextArea,
  TextField,
} from '@heroui/react'
import {
  type ChangeEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  api,
  type RagDocumentModel,
  type RagDocumentStatus,
  type RagQueryResponse,
} from '../../api/service'
import EmptyState from '../../components/EmptyState'
import { SparklesIcon } from '../../components/Icons'
import { formatDateTime } from '../../utils/datetime'

type RagKnowledgePanelProps = {
  isActive: boolean
}

type NoticeState = {
  tone: 'success' | 'error'
  message: string
}

const STATUS_META: Record<
  RagDocumentStatus,
  { label: string; className: string }
> = {
  queued: {
    label: '排队中',
    className: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-200',
  },
  indexing: {
    label: '索引中',
    className: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-200',
  },
  ready: {
    label: '已就绪',
    className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200',
  },
  failed: {
    label: '失败',
    className: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-200',
  },
  deleted: {
    label: '已删除',
    className: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-500/15 dark:text-zinc-200',
  },
}

const STATUS_FILTERS: Array<{ label: string; value: 'all' | RagDocumentStatus }> = [
  { label: '全部', value: 'all' },
  { label: '排队中', value: 'queued' },
  { label: '索引中', value: 'indexing' },
  { label: '已就绪', value: 'ready' },
  { label: '失败', value: 'failed' },
]

const formatBytes = (value: number) => {
  if (value < 1024) {
    return `${value} B`
  }

  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1)} KB`
  }

  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}

const isPlainTextFile = (file: File) => {
  const normalizedType = file.type.toLowerCase()
  const normalizedName = file.name.toLowerCase()
  return normalizedType === 'text/plain' || normalizedName.endsWith('.txt')
}

const RagKnowledgePanel = ({ isActive }: RagKnowledgePanelProps) => {
  const [documents, setDocuments] = useState<RagDocumentModel[]>([])
  const [documentsLoading, setDocumentsLoading] = useState(false)
  const [documentsError, setDocumentsError] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<'all' | RagDocumentStatus>('all')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [displayName, setDisplayName] = useState('')
  const [uploading, setUploading] = useState(false)
  const [deletingDocumentId, setDeletingDocumentId] = useState<string | null>(null)
  const [documentNotice, setDocumentNotice] = useState<NoticeState | null>(null)
  const [question, setQuestion] = useState('')
  const [selectedDocumentId, setSelectedDocumentId] = useState('')
  const [querying, setQuerying] = useState(false)
  const [queryError, setQueryError] = useState<string | null>(null)
  const [queryResult, setQueryResult] = useState<RagQueryResponse | null>(null)
  const [lastQuestion, setLastQuestion] = useState('')
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const hasLoadedRef = useRef(false)
  const documentsRequestInFlightRef = useRef(false)

  const loadDocuments = useCallback(async (options?: { silent?: boolean }) => {
    if (documentsRequestInFlightRef.current) {
      return
    }

    const silent = options?.silent ?? false
    documentsRequestInFlightRef.current = true

    if (!silent) {
      setDocumentsLoading(true)
    }
    setDocumentsError(null)

    try {
      const response = await api.listRagDocuments()
      if (!response.ok) {
        setDocumentsError(response.error)
        return
      }

      const nextDocuments = response.data
      setDocuments(nextDocuments)
      setSelectedDocumentId((current) =>
        current && !nextDocuments.some((document) => document.id === current)
          ? ''
          : current,
      )
    } finally {
      documentsRequestInFlightRef.current = false
      if (!silent) {
        setDocumentsLoading(false)
      }
    }
  }, [])

  const hasPendingDocuments = useMemo(
    () =>
      documents.some(
        (document) =>
          document.status === 'queued' || document.status === 'indexing',
      ),
    [documents],
  )

  useEffect(() => {
    if (!isActive || hasLoadedRef.current) {
      return
    }

    hasLoadedRef.current = true
    const timer = globalThis.setTimeout(() => {
      void loadDocuments()
    }, 0)

    return () => {
      globalThis.clearTimeout(timer)
    }
  }, [isActive, loadDocuments])

  useEffect(() => {
    if (!isActive || !hasPendingDocuments) {
      return
    }

    const intervalId = globalThis.setInterval(() => {
      void loadDocuments({ silent: true })
    }, 3000)

    return () => {
      globalThis.clearInterval(intervalId)
    }
  }, [hasPendingDocuments, isActive, loadDocuments])

  const filteredDocuments = useMemo(() => {
    if (statusFilter === 'all') {
      return documents
    }

    return documents.filter((document) => document.status === statusFilter)
  }, [documents, statusFilter])

  const readyDocuments = useMemo(
    () => documents.filter((document) => document.status === 'ready'),
    [documents],
  )

  const selectedDocument = useMemo(
    () => documents.find((document) => document.id === selectedDocumentId) ?? null,
    [documents, selectedDocumentId],
  )

  const queryDisabledReason = useMemo(() => {
    if (!question.trim()) {
      return '请输入问题。'
    }

    if (documentsLoading) {
      return '知识库文档仍在加载中。'
    }

    if (selectedDocument && selectedDocument.status !== 'ready') {
      return `当前文档状态为“${STATUS_META[selectedDocument.status].label}”，暂不可检索。`
    }

    if (!selectedDocument && readyDocuments.length === 0) {
      return '暂无已就绪文档，请先上传文本并等待索引完成。'
    }

    return null
  }, [documentsLoading, question, readyDocuments.length, selectedDocument])

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextFile = event.target.files?.[0] ?? null
    setDocumentNotice(null)

    if (!nextFile) {
      setSelectedFile(null)
      return
    }

    if (!isPlainTextFile(nextFile)) {
      event.target.value = ''
      setSelectedFile(null)
      setDocumentNotice({
        tone: 'error',
        message: '仅支持 .txt / text/plain 文本文件。',
      })
      return
    }

    setSelectedFile(nextFile)
  }

  const showQueryWarning =
    queryDisabledReason !== null && queryDisabledReason !== '请输入问题。'

  const handleUpload = async () => {
    if (!selectedFile) {
      setDocumentNotice({
        tone: 'error',
        message: '请先选择一个 .txt 文本文件。',
      })
      return
    }

    if (!isPlainTextFile(selectedFile)) {
      setDocumentNotice({
        tone: 'error',
        message: '仅支持 .txt / text/plain 文本文件。',
      })
      return
    }

    setUploading(true)
    setDocumentNotice(null)

    const response = await api.uploadRagDocument(
      selectedFile,
      displayName.trim() || undefined,
    )

    if (!response.ok) {
      setDocumentNotice({ tone: 'error', message: response.error })
      setUploading(false)
      return
    }

    setDocumentNotice({
      tone: 'success',
      message: '上传成功，文档已加入索引队列。',
    })
    setSelectedFile(null)
    setDisplayName('')
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
    await loadDocuments()
    setUploading(false)
  }

  const handleDelete = async (document: RagDocumentModel) => {
    const shouldDelete = globalThis.confirm(
      `确认删除知识库文档“${document.display_name}”？`,
    )
    if (!shouldDelete) {
      return
    }

    setDeletingDocumentId(document.id)
    setDocumentNotice(null)

    const response = await api.deleteRagDocument(document.id)
    if (!response.ok) {
      setDocumentNotice({ tone: 'error', message: response.error })
      setDeletingDocumentId(null)
      return
    }

    setDocumentNotice({
      tone: 'success',
      message: `已删除文档“${document.display_name}”，后台将重建索引。`,
    })

    if (selectedDocumentId === document.id) {
      setSelectedDocumentId('')
    }

    if (queryResult?.used_document_ids.includes(document.id)) {
      setQueryResult(null)
    }

    await loadDocuments()
    setDeletingDocumentId(null)
  }

  const handleQuery = async () => {
    if (queryDisabledReason) {
      setQueryError(queryDisabledReason)
      return
    }

    const normalizedQuestion = question.trim()
    setQuerying(true)
    setQueryError(null)
    setQueryResult(null)
    setLastQuestion(normalizedQuestion)

    const response = await api.queryRag({
      question: normalizedQuestion,
      document_id: selectedDocumentId || undefined,
    })

    if (!response.ok) {
      setQueryError(response.error)
      setQuerying(false)
      return
    }

    setQueryResult(response.data)
    setQuerying(false)
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[1.05fr_1.25fr]">
      <div className="space-y-4">
        {documentNotice ? (
          <div
            className={`rounded-md px-4 py-3 text-sm ${
              documentNotice.tone === 'success'
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-200'
                : 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-200'
            }`}
          >
            {documentNotice.message}
          </div>
        ) : null}

        <Card className="app-surface rounded-lg">
          <Card.Header className="flex flex-col items-start gap-1">
            <p className="text-base font-semibold text-[var(--ink-strong)]">
              上传文本
            </p>
            <p className="text-sm text-[var(--ink-soft)]">
              仅支持 `text/plain` 文本，上传后会异步构建你的个人知识库索引。
            </p>
          </Card.Header>
          <Card.Content className="space-y-3 px-4 pb-4">
            <label className="space-y-1">
              <span className="app-label block">选择文件</span>
              <div className="rounded-lg border border-dashed border-[var(--surface-border)] bg-[var(--surface-muted)] px-3 py-4">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,text/plain"
                  className="block w-full text-sm text-[var(--ink-soft)]"
                  onChange={handleFileChange}
                />
                <p className="mt-2 text-xs text-[var(--ink-soft)]">
                  {selectedFile
                    ? `已选择：${selectedFile.name}`
                    : '请选择一个 .txt 文本文件。'}
                </p>
              </div>
            </label>

            <label className="space-y-1">
              <span className="app-label block">显示名称（可选）</span>
              <input
                className="app-input"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="例如：产品访谈纪要"
              />
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                className="app-btn app-btn-primary"
                onPress={handleUpload}
                isPending={uploading}
                isDisabled={!selectedFile}
              >
                上传并入队
              </Button>
              <p className="text-xs text-[var(--ink-soft)]">
                上传成功后可立即在下方列表看到 `queued` 状态。
              </p>
            </div>
          </Card.Content>
        </Card>

        <Card className="app-surface rounded-lg">
          <Card.Header className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-base font-semibold text-[var(--ink-strong)]">
                文档列表
              </p>
              <p className="text-sm text-[var(--ink-soft)]">
                共 {documents.length} 条，已就绪 {readyDocuments.length} 条。
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="app-input min-w-[110px]"
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as 'all' | RagDocumentStatus)
                }
              >
                {STATUS_FILTERS.map((filter) => (
                  <option key={filter.value} value={filter.value}>
                    {filter.label}
                  </option>
                ))}
              </select>
              <Button
                variant="secondary"
                className="app-btn"
                onPress={() => void loadDocuments()}
                isPending={documentsLoading}
              >
                刷新
              </Button>
            </div>
          </Card.Header>
          <Card.Content className="space-y-3 px-4 pb-4">
            {documentsError ? (
              <div className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-200">
                {documentsError}
              </div>
            ) : null}

            {documentsLoading && documents.length === 0 ? (
              <div className="flex items-center justify-center py-12">
                <Spinner />
              </div>
            ) : filteredDocuments.length ? (
              filteredDocuments.map((document) => (
                <div
                  key={document.id}
                  className="rounded-lg border border-[var(--surface-border)] bg-[var(--surface-muted)] p-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[var(--ink-strong)]">
                        {document.display_name}
                      </p>
                      <p className="mt-1 text-xs text-[var(--ink-soft)]">
                        原文件：{document.original_filename}
                      </p>
                    </div>
                    <span
                      className={`inline-flex rounded-full px-2 py-1 text-[11px] font-semibold ${STATUS_META[document.status].className}`}
                    >
                      {STATUS_META[document.status].label}
                    </span>
                  </div>

                  <div className="mt-3 grid gap-1 text-xs text-[var(--ink-soft)]">
                    <p>大小：{formatBytes(document.size_bytes)}</p>
                    <p>上传时间：{formatDateTime(document.created_at)}</p>
                    <p>索引时间：{formatDateTime(document.indexed_at)}</p>
                    {document.error_message ? (
                      <p className="text-red-700 dark:text-red-200">
                        错误信息：{document.error_message}
                      </p>
                    ) : null}
                  </div>

                  <div className="mt-3 flex items-center justify-end">
                    <Button
                      variant="secondary"
                      className="app-btn"
                      onPress={() => void handleDelete(document)}
                      isPending={deletingDocumentId === document.id}
                      isDisabled={Boolean(deletingDocumentId)}
                    >
                      删除文档
                    </Button>
                  </div>
                </div>
              ))
            ) : (
              <EmptyState
                title="还没有知识库文档"
                description="上传一个 .txt 文本文件后，这里会显示索引状态与元数据。"
                actionLabel="刷新列表"
                onAction={() => void loadDocuments()}
                icon={<SparklesIcon className="h-6 w-6" />}
              />
            )}
          </Card.Content>
        </Card>
      </div>

      <div className="space-y-4">
        <Card className="app-surface rounded-lg">
          <Card.Header className="flex flex-col items-start gap-1">
            <p className="text-base font-semibold text-[var(--ink-strong)]">
              知识库提问
            </p>
            <p className="text-sm text-[var(--ink-soft)]">
              可选择限定到单个文档，也可以对所有已就绪文档进行检索问答。
            </p>
          </Card.Header>
          <Card.Content className="space-y-3 px-4 pb-4">
            <TextField
              value={question}
              onChange={setQuestion}
              className="space-y-1"
            >
              <Label className="app-label">问题</Label>
              <TextArea
                className="app-input app-textarea"
                placeholder="例如：总结上传文档里的关键结论，并附带依据。"
              />
            </TextField>

            <label className="space-y-1">
              <span className="app-label block">文档过滤</span>
              <select
                className="app-input"
                value={selectedDocumentId}
                onChange={(event) => setSelectedDocumentId(event.target.value)}
              >
                <option value="">全部已就绪文档</option>
                {documents.map((document) => (
                  <option key={document.id} value={document.id}>
                    {document.display_name} [{STATUS_META[document.status].label}]
                  </option>
                ))}
              </select>
            </label>

            <div className="rounded-lg bg-[var(--surface-muted)] px-3 py-3 text-xs text-[var(--ink-soft)]">
              {selectedDocument ? (
                <p>
                  当前文档状态：{STATUS_META[selectedDocument.status].label}。
                  只有 `已就绪` 文档才允许发起查询。
                </p>
              ) : (
                <p>
                  当前将从所有已就绪文档中检索，上限默认 `top_k = 8`。
                </p>
              )}
            </div>

            {showQueryWarning ? (
              <div className="rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-700 dark:bg-amber-500/10 dark:text-amber-200">
                {queryDisabledReason}
              </div>
            ) : null}

            <div className="flex items-center gap-2">
              <Button
                variant="primary"
                className="app-btn app-btn-primary"
                onPress={handleQuery}
                isPending={querying}
                isDisabled={Boolean(queryDisabledReason)}
              >
                开始检索
              </Button>
            </div>
          </Card.Content>
        </Card>

        <Card className="app-surface rounded-lg">
          <Card.Header className="flex flex-col items-start gap-1">
            <p className="text-base font-semibold text-[var(--ink-strong)]">
              答案与引用
            </p>
            {lastQuestion ? (
              <p className="text-sm text-[var(--ink-soft)]">
                最近问题：{lastQuestion}
              </p>
            ) : null}
          </Card.Header>
          <Card.Content className="space-y-4 px-4 pb-4">
            {queryError ? (
              <div className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-200">
                {queryError}
              </div>
            ) : null}

            {querying ? (
              <div className="flex items-center justify-center py-12">
                <Spinner />
              </div>
            ) : queryResult ? (
              <>
                <div className="rounded-lg bg-[var(--surface-muted)] px-4 py-4 text-sm leading-relaxed text-[var(--ink-strong)]">
                  <p className="mb-2 text-xs uppercase tracking-[0.2em] text-[var(--ink-soft)]">
                    Answer
                  </p>
                  <p className="whitespace-pre-wrap">{queryResult.answer}</p>
                </div>

                <div className="rounded-lg bg-[var(--surface-muted)] px-3 py-3 text-xs text-[var(--ink-soft)]">
                  {selectedDocument ? (
                    <p>
                      本次查询限定文档：{selectedDocument.display_name}。
                    </p>
                  ) : (
                    <p>
                      本次命中文档数：{queryResult.used_document_ids.length}。
                    </p>
                  )}
                </div>

                {queryResult.sources.length ? (
                  <div className="space-y-3">
                    {queryResult.sources.map((source, index) => (
                      <div
                        key={`${source.chunk_id ?? 'source'}-${index}`}
                        className="rounded-lg border border-[var(--surface-border)] bg-[var(--surface-muted)] px-4 py-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-[var(--ink-strong)]">
                            {source.file_name ?? '未命名文档'}
                          </p>
                          {typeof source.score === 'number' ? (
                            <span className="text-xs text-[var(--ink-soft)]">
                              score {source.score.toFixed(3)}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--ink-soft)]">
                          {source.excerpt}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-[var(--ink-soft)]">
                    本次查询没有返回可展示的引用片段。
                  </p>
                )}
              </>
            ) : (
              <EmptyState
                title="开始一次知识库问答"
                description="上传文本并等待文档进入“已就绪”后，就可以在这里看到答案和引用片段。"
                icon={<SparklesIcon className="h-6 w-6" />}
              />
            )}
          </Card.Content>
        </Card>
      </div>
    </div>
  )
}

export default RagKnowledgePanel
