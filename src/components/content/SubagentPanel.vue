<script setup lang="ts">
import { computed, ref } from 'vue'
import type { AgentRow } from '../../api/normalizers/subagents'
import { t } from '../../composables/useUiLanguage'

const props = defineProps<{ agents: AgentRow[] }>()
const expanded = ref(false)
const selected = ref('')
const running = computed(() => props.agents.filter(agent => agent.status === 'Running').length)
const started = computed(() => props.agents.filter(agent => agent.status === 'Started').length)
const failed = computed(() => props.agents.filter(agent => agent.status === 'Failed').length)
</script>

<template>
  <section class="subagent-panel" :aria-label="t('Subagents')">
    <button class="panel-toggle" type="button" :aria-expanded="expanded" @click="expanded = !expanded">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
        <circle cx="4" cy="3" r="2" /><circle cx="12" cy="8" r="2" /><circle cx="12" cy="13" r="2" />
        <path d="M4 5v6q0 2 2 2h4M4 8h6" />
      </svg>
      <strong>{{ t('Subagents') }}</strong>
      <span class="count">{{ agents.length }}</span>
      <span class="summary" aria-live="polite">
        <span v-if="running" data-status="Running">{{ t('Running') }} {{ running }}</span>
        <span v-else-if="started">{{ t('Started') }} {{ started }}</span>
        <span v-if="failed" data-status="Failed">{{ t('Failed') }} {{ failed }}</span>
        <span v-if="!running && !failed && agents.every(a => a.status === 'Completed')" data-status="Completed">{{ t('Completed') }}</span>
      </span>
      <svg class="chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
        <path d="m6 3 5 5-5 5" />
      </svg>
    </button>
    <ul v-if="expanded" class="agent-list">
      <li v-for="agent in agents" :key="agent.threadId">
        <button type="button" class="agent" :aria-expanded="selected === agent.threadId"
          :style="{ paddingInlineStart: 1 + Math.min(4, Math.max(0, agent.path.split('/').length - 3)) + 'rem' }"
          @click="selected = selected === agent.threadId ? '' : agent.threadId">
          <span class="branch" aria-hidden="true"></span>
          <span class="name" :title="agent.path || agent.threadId">{{ agent.path || agent.threadId }}</span>
          <span class="state" :data-status="agent.status">{{ t(agent.status) }}</span>
          <svg class="chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
            <path d="m6 3 5 5-5 5" />
          </svg>
        </button>
        <div v-if="selected === agent.threadId" class="details">
          <div class="meta">
            <span>{{ agent.model }}</span>
            <RouterLink :to="{ name: 'thread', params: { threadId: agent.threadId } }">{{ t('Open chat') }} →</RouterLink>
          </div>
          <ol>
            <li v-for="event in agent.events" :key="event.key">
              <strong>{{ t(event.action) }}<template v-if="event.status && event.status !== event.action"> · {{ t(event.status) }}</template></strong>
              <p v-if="event.prompt">{{ event.prompt }}</p>
              <p v-if="event.message">{{ event.message }}</p>
            </li>
          </ol>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.subagent-panel {
  --line: #e4e4e7;
  --surface: #fafafa;
  --muted: #52525b;
  --accent: #1d4ed8;
  --success: #047857;
  --error: #be123c;
  flex: none;
  margin: 0 clamp(8px, 2vw, 24px);
  border: 1px solid var(--line);
  border-radius: 12px;
  overflow: hidden;
  font-size: 13px;
  background: var(--surface);
  color: #27272a;
}
button, .summary, .state, .meta { display: flex; align-items: center; gap: 8px; }
button { width: 100%; padding: 9px 12px; text-align: left; cursor: pointer; }
button:hover, .count { background: color-mix(in srgb, currentColor 6%, transparent); }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.chevron { flex: none; color: var(--muted); }
[aria-expanded="true"] > .chevron { transform: rotate(90deg); }
.count { padding: 0 7px; border-radius: 8px; }
.summary, .state { margin-left: auto; font-size: 12px; color: var(--muted); }
.state::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
[data-status="Running"], a { color: var(--accent); }
[data-status="Completed"] { color: var(--success); }
[data-status="Failed"], [data-status="Not found"] { color: var(--error); }
.agent-list { max-height: 34dvh; overflow-y: auto; overscroll-behavior: contain; border-top: 1px solid var(--line); }
.branch { width: 10px; height: 12px; border: solid var(--line); border-width: 0 0 2px 2px; border-bottom-left-radius: 5px; flex: none; }
.name { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-family: monospace; }
.details { padding: 0 16px 12px 34px; overflow-wrap: anywhere; }
.meta { justify-content: space-between; flex-wrap: wrap; }
.meta, strong { font-weight: 600; }
.meta, ol strong { font-size: 12px; color: var(--muted); }
ol li { border-left: 2px solid var(--line); margin-top: 8px; padding-left: 10px; }
p { white-space: pre-wrap; margin-top: 4px; }
a:hover { text-decoration: underline; }
</style>
