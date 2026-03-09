import { Button } from '@heroui/react'
import { useState } from 'react'
import PageHeader from '../components/PageHeader'
import AgentChatPanel from './agent/AgentChatPanel'
import RagKnowledgePanel from './agent/RagKnowledgePanel'

type AgentView = 'agent' | 'knowledge'

const VIEW_OPTIONS: Array<{ key: AgentView; label: string }> = [
  { key: 'agent', label: 'Agent 对话' },
  { key: 'knowledge', label: '知识库问答' },
]

const AgentPage = () => {
  const [activeView, setActiveView] = useState<AgentView>('agent')

  return (
    <div className="space-y-4">
      <PageHeader
        title="AI 助手"
        description="在任务代理与私人文本知识库问答之间切换。"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {VIEW_OPTIONS.map((view) => (
              <Button
                key={view.key}
                variant="secondary"
                className={`app-btn ${
                  activeView === view.key
                    ? 'bg-[var(--accent-glass)] border-[var(--accent-border)] font-semibold'
                    : ''
                }`}
                onPress={() => setActiveView(view.key)}
              >
                {view.label}
              </Button>
            ))}
          </div>
        }
      />

      <div className={activeView === 'agent' ? 'block' : 'hidden'}>
        <AgentChatPanel />
      </div>

      <div className={activeView === 'knowledge' ? 'block' : 'hidden'}>
        <RagKnowledgePanel isActive={activeView === 'knowledge'} />
      </div>
    </div>
  )
}

export default AgentPage
