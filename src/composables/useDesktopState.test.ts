import { composerRecovery } from '../components/content/composerRecovery'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildWorkspaceRootsProjectOrderState,
  collectWorkspaceRootPathsForProjectRemoval,
  filterGroupsByWorkspaceRoots,
  findAdjacentThreadId,
  removeThreadFromGroups,
  isThreadUnreadByLastRead,
  useDesktopState,
} from './useDesktopState'
import type { UiProjectGroup } from '../types/codex'
import type { WorkspaceRootsState } from '../api/codexGateway'

const gatewayMocks = vi.hoisted(() => ({
  archiveThread: vi.fn(),
  forkThread: vi.fn(),
  getAccountRateLimits: vi.fn(),
  getAvailableCollaborationModes: vi.fn(),
  getAvailableModelIds: vi.fn(),
  getCurrentModelConfig: vi.fn(),
  getPendingServerRequests: vi.fn(),
  getSkillsList: vi.fn(),
  getThreadDetail: vi.fn(),
  getThreadGroupsPage: vi.fn(),
  getThreadQueueState: vi.fn(),
  getThreadTitleCache: vi.fn(),
  getWorkspaceRootsState: vi.fn(),
  interruptThreadTurn: vi.fn(),
  persistThreadTitle: vi.fn(),
  renameThread: vi.fn(),
  replyToServerRequest: vi.fn(),
  resumeThread: vi.fn(),
  revertThreadFileChanges: vi.fn(),
  rollbackThread: vi.fn(),
  setCodexSpeedMode: vi.fn(),
  setThreadQueueState: vi.fn(),
  setWorkspaceRootsState: vi.fn(),
  startThread: vi.fn(),
  startThreadTurn: vi.fn(),
  subscribeCodexNotifications: vi.fn(),
}))

vi.mock('../api/codexGateway', () => ({
  ...gatewayMocks,
  getBackgroundThreadListLimit: vi.fn(() => 100),
  pickCodexRateLimitSnapshot: vi.fn(() => null),
}))

function thread(id: string, cwd: string, options: { hasWorktree?: boolean } = {}) {
  return {
    id,
    title: id,
    projectName: cwd ? cwd.split('/').at(-1) || cwd : 'Projectless',
    cwd,
    hasWorktree: options.hasWorktree ?? false,
    createdAtIso: '2026-04-28T00:00:00.000Z',
    updatedAtIso: '2026-04-28T00:00:00.000Z',
    preview: '',
    unread: false,
    inProgress: false,
  }
}

function installTestWindow(initialStorage: Record<string, string> = {}) {
  const store = new Map(Object.entries(initialStorage))
  vi.stubGlobal('window', {
    localStorage: {
      getItem: vi.fn((key: string) => store.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => {
        store.set(key, value)
      }),
      removeItem: vi.fn((key: string) => {
        store.delete(key)
      }),
    },
    setTimeout: vi.fn(),
    clearTimeout: vi.fn(),
  })
}

const snapshot = (state: unknown, revision = 'r1') => ({ state, revision })

beforeEach(() => {
  vi.clearAllMocks()
  gatewayMocks.getThreadQueueState.mockResolvedValue(snapshot({}))
  gatewayMocks.setThreadQueueState.mockResolvedValue('r2')
  gatewayMocks.getThreadTitleCache.mockResolvedValue({ titles: {} })
  gatewayMocks.getWorkspaceRootsState.mockRejectedValue(new Error('no workspace roots state'))
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('filterGroupsByWorkspaceRoots', () => {
  it('keeps projectless chats visible when workspace roots are configured', () => {
    const groups: UiProjectGroup[] = [
      {
        projectName: 'Projectless',
        threads: [thread('projectless-chat', '')],
      },
      {
        projectName: 'allowed-project',
        threads: [thread('allowed-chat', '/tmp/allowed-project')],
      },
      {
        projectName: 'other-project',
        threads: [thread('other-chat', '/tmp/other-project')],
      },
    ]
    const rootsState: WorkspaceRootsState = {
      order: ['/tmp/allowed-project'],
      labels: {},
      active: ['/tmp/allowed-project'],
      projectOrder: [],
    }

    expect(filterGroupsByWorkspaceRoots(groups, rootsState).map((group) => group.projectName)).toEqual([
      'Projectless',
      'allowed-project',
    ])
  })

  it('keeps workspace roots with the same folder name as separate projects', () => {
    const groups: UiProjectGroup[] = [
      {
        projectName: 'api',
        threads: [
          thread('first-api-chat', '/tmp/first/api'),
          thread('second-api-chat', '/tmp/second/api'),
        ],
      },
    ]
    const rootsState: WorkspaceRootsState = {
      order: ['/tmp/first/api', '/tmp/second/api'],
      labels: {},
      active: ['/tmp/first/api', '/tmp/second/api'],
      projectOrder: [],
    }

    expect(filterGroupsByWorkspaceRoots(groups, rootsState).map((group) => group.projectName)).toEqual([
      '/tmp/first/api',
      '/tmp/second/api',
    ])
  })

  it('uses Codex project-order when workspace roots are hydrated', () => {
    const groups: UiProjectGroup[] = [
      {
        projectName: 'alpha',
        threads: [thread('alpha-chat', '/tmp/alpha')],
      },
      {
        projectName: 'beta',
        threads: [thread('beta-chat', '/tmp/beta')],
      },
    ]
    const rootsState: WorkspaceRootsState = {
      order: ['/tmp/alpha', '/tmp/beta'],
      labels: {},
      active: ['/tmp/alpha'],
      projectOrder: ['/tmp/beta', '/tmp/alpha'],
    }

    expect(filterGroupsByWorkspaceRoots(groups, rootsState).map((group) => group.projectName)).toEqual([
      'beta',
      'alpha',
    ])
  })

  it('keeps empty duplicate workspace roots visible in Codex project order', () => {
    const groups: UiProjectGroup[] = [
      {
        projectName: 'TestChat',
        threads: [thread('testchat-chat', '/Users/igor/temp/TestChat')],
      },
    ]
    const rootsState: WorkspaceRootsState = {
      order: ['/Users/igor/Documents/New project 2/TestChat', '/Users/igor/temp/TestChat'],
      labels: {},
      active: ['/Users/igor/Documents/New project 2/TestChat', '/Users/igor/temp/TestChat'],
      projectOrder: ['/Users/igor/Documents/New project 2/TestChat', '/Users/igor/temp/TestChat'],
    }

    expect(filterGroupsByWorkspaceRoots(groups, rootsState).map((group) => [group.projectName, group.threads.length])).toEqual([
      ['/Users/igor/Documents/New project 2/TestChat', 0],
      ['/Users/igor/temp/TestChat', 1],
    ])
  })

  it('keeps remote projects from Codex project order visible as empty project rows', () => {
    const groups: UiProjectGroup[] = []
    const rootsState: WorkspaceRootsState = {
      order: ['/tmp/local-project'],
      labels: {},
      active: ['/tmp/local-project'],
      projectOrder: ['remote-project-id', '/tmp/local-project'],
      remoteProjects: [{
        id: 'remote-project-id',
        hostId: 'remote-ssh-discovered:a1',
        remotePath: '/home/ubuntu',
        label: 'ubuntu',
      }],
    }

    expect(filterGroupsByWorkspaceRoots(groups, rootsState).map((group) => [group.projectName, group.threads.length])).toEqual([
      ['remote-project-id', 0],
      ['local-project', 0],
    ])
  })

  it('keeps managed worktree threads under the matching workspace root project', () => {
    const groups: UiProjectGroup[] = [
      {
        projectName: 'codex-web-local',
        threads: [
          thread('main-chat', '/Users/igor/Git-projects/codex-web-local'),
          thread('worktree-chat', '/Users/igor/.codex/worktrees/53e7/codex-web-local', { hasWorktree: true }),
        ],
      },
    ]
    const rootsState: WorkspaceRootsState = {
      order: ['/Users/igor/Git-projects/codex-web-local'],
      labels: {},
      active: ['/Users/igor/Git-projects/codex-web-local'],
      projectOrder: ['/Users/igor/Git-projects/codex-web-local'],
    }

    expect(filterGroupsByWorkspaceRoots(groups, rootsState).map((group) => [group.projectName, group.threads.map((row) => row.id)])).toEqual([
      ['codex-web-local', ['main-chat', 'worktree-chat']],
    ])
  })

  it('keeps unregistered managed worktrees under the main root when another managed worktree root is registered', () => {
    const groups: UiProjectGroup[] = [
      {
        projectName: 'codex-web-local',
        threads: [
          thread('main-chat', '/Users/igor/Git-projects/codex-web-local'),
          thread('registered-worktree-chat', '/Users/igor/.codex/worktrees/a77f/codex-web-local', { hasWorktree: true }),
          thread('unregistered-worktree-chat', '/Users/igor/.codex/worktrees/53e7/codex-web-local', { hasWorktree: true }),
        ],
      },
    ]
    const rootsState: WorkspaceRootsState = {
      order: [
        '/Users/igor/Git-projects/codex-web-local',
        '/Users/igor/.codex/worktrees/a77f/codex-web-local',
      ],
      labels: {
        '/Users/igor/.codex/worktrees/a77f/codex-web-local': 'codex-web-local2',
      },
      active: ['/Users/igor/Git-projects/codex-web-local'],
      projectOrder: ['/Users/igor/Git-projects/codex-web-local'],
    }

    expect(filterGroupsByWorkspaceRoots(groups, rootsState).map((group) => [group.projectName, group.threads.map((row) => row.id)])).toEqual([
      ['/Users/igor/Git-projects/codex-web-local', ['main-chat', 'unregistered-worktree-chat']],
      ['/Users/igor/.codex/worktrees/a77f/codex-web-local', ['registered-worktree-chat']],
    ])
  })

  it('does not group unrelated git worktrees under a same-leaf workspace root project', () => {
    const groups: UiProjectGroup[] = [
      {
        projectName: 'codex-web-local',
        threads: [
          thread('main-chat', '/Users/igor/Git-projects/codex-web-local'),
          thread('other-git-worktree-chat', '/tmp/other/.git/worktrees/codex-web-local', { hasWorktree: true }),
        ],
      },
    ]
    const rootsState: WorkspaceRootsState = {
      order: ['/Users/igor/Git-projects/codex-web-local'],
      labels: {},
      active: ['/Users/igor/Git-projects/codex-web-local'],
      projectOrder: ['/Users/igor/Git-projects/codex-web-local'],
    }

    expect(filterGroupsByWorkspaceRoots(groups, rootsState).map((group) => [group.projectName, group.threads.map((row) => row.id)])).toEqual([
      ['/Users/igor/Git-projects/codex-web-local', ['main-chat']],
    ])
  })
})

describe('removeThreadFromGroups', () => {
  it('removes an archived thread and drops the now-empty project group', () => {
    const groups: UiProjectGroup[] = [
      {
        projectName: 'alpha',
        threads: [thread('keep-alpha', '/tmp/alpha')],
      },
      {
        projectName: 'archived-project',
        threads: [thread('archive-me', '/tmp/archived-project')],
      },
      {
        projectName: 'beta',
        threads: [thread('keep-beta', '/tmp/beta')],
      },
      {
        projectName: 'empty-workspace-root',
        threads: [],
      },
    ]

    expect(removeThreadFromGroups(groups, 'archive-me').map((group) => [
      group.projectName,
      group.threads.map((row) => row.id),
    ])).toEqual([
      ['alpha', ['keep-alpha']],
      ['beta', ['keep-beta']],
      ['empty-workspace-root', []],
    ])
  })

  it('preserves referential identity when the thread is absent', () => {
    const groups: UiProjectGroup[] = [
      {
        projectName: 'alpha',
        threads: [thread('keep-alpha', '/tmp/alpha')],
      },
    ]

    expect(removeThreadFromGroups(groups, 'missing-thread')).toBe(groups)
  })
})

describe('workspace roots project persistence helpers', () => {
  it('collects duplicate-path project roots by full path when removing a project', () => {
    const rootsState: WorkspaceRootsState = {
      order: ['/tmp/first/api', '/tmp/second/api'],
      labels: {
        '/tmp/first/api': 'First API',
        '/tmp/second/api': 'Second API',
      },
      active: ['/tmp/first/api'],
      projectOrder: ['/tmp/first/api', '/tmp/second/api'],
    }

    expect([...collectWorkspaceRootPathsForProjectRemoval(rootsState, '/tmp/first/api')]).toEqual([
      '/tmp/first/api',
    ])
  })

  it('preserves remote project ids in explicit project order when persisting workspace roots', () => {
    const groups: UiProjectGroup[] = [
      {
        projectName: 'local-project',
        threads: [thread('local-chat', '/tmp/local-project')],
      },
    ]
    const rootsState: WorkspaceRootsState = {
      order: ['/tmp/local-project'],
      labels: {},
      active: ['/tmp/local-project'],
      projectOrder: ['remote-project-id', '/tmp/local-project'],
      remoteProjects: [{
        id: 'remote-project-id',
        hostId: 'remote-ssh-discovered:a1',
        remotePath: '/home/ubuntu',
        label: 'ubuntu',
      }],
    }

    expect(buildWorkspaceRootsProjectOrderState(rootsState, ['remote-project-id', 'local-project'], groups)).toEqual({
      order: ['/tmp/local-project'],
      active: ['/tmp/local-project'],
      projectOrder: ['remote-project-id', '/tmp/local-project'],
    })
  })
})

describe('thread unread state helpers', () => {
  const cutoffIso = '2026-05-01T12:00:00.000Z'

  it('uses the initialization cutoff when a thread has no read state', () => {
    expect(isThreadUnreadByLastRead('2026-05-01T11:59:59.000Z', undefined, cutoffIso)).toBe(false)
    expect(isThreadUnreadByLastRead('2026-05-01T12:00:01.000Z', undefined, cutoffIso)).toBe(true)
  })

  it('uses per-thread read state instead of the global cutoff after a thread is read', () => {
    expect(isThreadUnreadByLastRead(
      '2026-05-01T12:30:00.000Z',
      '2026-05-01T12:45:00.000Z',
      cutoffIso,
    )).toBe(false)
    expect(isThreadUnreadByLastRead(
      '2026-05-01T12:50:00.000Z',
      '2026-05-01T12:45:00.000Z',
      cutoffIso,
    )).toBe(true)
  })
})

describe('collaboration mode selection', () => {
  it('can prime an empty selected thread without clearing persisted selection', () => {
    installTestWindow({
      'codex-web-local.selected-thread-id.v1': 'thread-a',
    })

    const state = useDesktopState()

    expect(state.selectedThreadId.value).toBe('thread-a')

    state.primeSelectedThread('', { persist: false })

    expect(state.selectedThreadId.value).toBe('')
    expect(window.localStorage.getItem('codex-web-local.selected-thread-id.v1')).toBe('thread-a')
  })

  it('does not carry plan mode from new chats into existing threads', () => {
    installTestWindow({
      'codex-web-local.collaboration-mode.v1': 'plan',
    })

    const state = useDesktopState()

    expect(state.selectedCollaborationMode.value).toBe('default')

    state.setSelectedCollaborationMode('plan')

    expect(state.selectedCollaborationMode.value).toBe('plan')
    expect(window.localStorage.getItem('codex-web-local.collaboration-mode-by-context.v1')).toBe(null)

    state.primeSelectedThread('thread-a')

    expect(state.selectedCollaborationMode.value).toBe('default')

    state.setSelectedCollaborationMode('plan')
    state.primeSelectedThread('thread-b')

    expect(state.selectedCollaborationMode.value).toBe('default')

    state.primeSelectedThread('thread-a')

    expect(state.selectedCollaborationMode.value).toBe('plan')
  })
})

describe('thinking effort preferences', () => {
  it('keeps Extra High through config refresh, thread switches and a new app instance', async () => {
    installTestWindow()
    gatewayMocks.getThreadGroupsPage.mockResolvedValue({
      groups: [{ projectName: 'Project', threads: [thread('thread-1', '/tmp/project'), thread('thread-2', '/tmp/project')] }],
      nextCursor: null,
    })
    gatewayMocks.getAvailableCollaborationModes.mockResolvedValue([{ value: 'default', label: 'Default' }])
    gatewayMocks.getSkillsList.mockResolvedValue([])
    gatewayMocks.getAccountRateLimits.mockResolvedValue(null)
    gatewayMocks.getCurrentModelConfig.mockResolvedValue({
      model: 'gpt-6.1-sol', providerId: '', reasoningEffort: 'medium', speedMode: 'standard',
    })
    gatewayMocks.getAvailableModelIds.mockImplementation(async (options?: { onReasoningMetadata?: (models: unknown[]) => void }) => {
      options?.onReasoningMetadata?.([{
        id: 'gpt-6.1-sol', defaultReasoningEffort: 'medium', supportedReasoningEfforts: ['medium', 'high', 'xhigh'],
      }])
      return ['gpt-6.1-sol']
    })

    const state = useDesktopState()
    state.primeSelectedThread('thread-1')
    state.setSelectedModelIdForThread('thread-1', 'gpt-6.1-sol')
    state.setSelectedReasoningEffort('xhigh')
    await state.refreshAll({ includeSelectedThreadMessages: false, awaitAncillaryRefreshes: true })

    expect(state.selectedReasoningEffort.value).toBe('xhigh')
    state.primeSelectedThread('thread-2')
    state.setSelectedReasoningEffort('high')
    state.primeSelectedThread('thread-1')
    expect(state.selectedReasoningEffort.value).toBe('xhigh')
    expect(JSON.parse(window.localStorage.getItem('codex-web-local.selected-reasoning-by-context.v1') ?? '{}')).toMatchObject({
      'thread-1': 'xhigh', 'thread-2': 'high',
    })
    const reopened = useDesktopState()
    expect(reopened.selectedReasoningEffort.value).toBe('xhigh')
  })

  it('reconciles effort to the selected model supportedReasoningEfforts', async () => {
    installTestWindow()
    gatewayMocks.getThreadGroupsPage.mockResolvedValue({ groups: [], nextCursor: null })
    gatewayMocks.getAvailableCollaborationModes.mockResolvedValue([{ value: 'default', label: 'Default' }])
    gatewayMocks.getSkillsList.mockResolvedValue([])
    gatewayMocks.getAccountRateLimits.mockResolvedValue(null)
    gatewayMocks.getCurrentModelConfig.mockResolvedValue({
      model: 'limited-model', providerId: '', reasoningEffort: 'medium', speedMode: 'standard',
    })
    gatewayMocks.getAvailableModelIds.mockImplementation(async (options?: { onReasoningMetadata?: (models: unknown[]) => void }) => {
      options?.onReasoningMetadata?.([{
        id: 'limited-model', defaultReasoningEffort: 'low', supportedReasoningEfforts: ['low', 'medium'],
      }])
      return ['limited-model']
    })

    const state = useDesktopState()
    state.setSelectedReasoningEffort('xhigh')
    await state.refreshAll({ includeSelectedThreadMessages: false, awaitAncillaryRefreshes: true })
    expect(state.selectedReasoningEffort.value).toBe('low')
  })

  it('restores a catalog effort across model and provider switches and browser reload', async () => {
    installTestWindow()
    const model = 'astra'
    const catalog = [
      { id: model, defaultReasoningEffort: 'medium', supportedReasoningEfforts: ['medium', 'ultra', 'persistent'] },
      { id: 'limited', defaultReasoningEffort: 'low', supportedReasoningEfforts: ['low', 'medium'] },
    ]
    let providerId = 'openai'
    gatewayMocks.getSkillsList.mockResolvedValue([])
    gatewayMocks.getCurrentModelConfig.mockImplementation(async () => ({
      model, providerId, reasoningEffort: 'ultra', speedMode: 'standard',
    }))
    gatewayMocks.getAvailableModelIds.mockImplementation(async (options: { onReasoningMetadata: (models: unknown[]) => void }) => {
      options.onReasoningMetadata(providerId === 'openai' ? catalog : [])
      return [model, 'limited', 'unknown']
    })

    const state = useDesktopState()
    await state.selectThread('')
    expect(state.selectedReasoningEffort.value).toBe('ultra')
    state.setSelectedReasoningEffort('persistent')
    state.setSelectedModelIdForThread('__new-thread__', 'limited')
    expect(state.selectedReasoningEffort.value).toBe('low')
    state.setSelectedReasoningEffort('ultra')
    expect(state.selectedReasoningEffort.value).toBe('low')
    state.setSelectedModelId('unknown')
    expect(state.selectedReasoningEffort.value).toBe('medium')
    state.setSelectedModelId(model)
    expect(state.selectedReasoningEffort.value).toBe('persistent')
    providerId = 'openrouter'
    await state.selectThread('')
    expect(state.availableModelReasoningMetadata.value).toEqual([])
    expect(state.selectedReasoningEffort.value).toBe('medium')
    state.setSelectedReasoningEffort('high')

    providerId = 'openai'
    const reopened = useDesktopState()
    await reopened.selectThread('')
    expect(reopened.selectedReasoningEffort.value).toBe('persistent')
    expect(gatewayMocks.getAvailableModelIds).toHaveBeenCalledTimes(3)
  })

  it('honors resumed effort, queues the selected effort and restores the local choice after reload', async () => {
    installTestWindow()
    const model = 'astra'
    gatewayMocks.getSkillsList.mockResolvedValue([])
    gatewayMocks.getCurrentModelConfig.mockResolvedValue({
      model, providerId: 'openai', reasoningEffort: 'medium', speedMode: 'standard',
    })
    gatewayMocks.getAvailableModelIds.mockImplementation(async (options: { onReasoningMetadata: (models: unknown[]) => void }) => {
      options.onReasoningMetadata([{
        id: model, defaultReasoningEffort: 'medium', supportedReasoningEfforts: ['medium', 'ultra', 'persistent'],
      }])
      return [model]
    })
    gatewayMocks.resumeThread.mockResolvedValue({
      model, modelProvider: 'openai', reasoningEffort: 'ultra', messages: [], inProgress: true,
      activeTurnId: 'turn-1', turnIndexByTurnId: {}, hasMoreOlder: false,
    })
    const state = useDesktopState()
    await state.selectThread('existing-thread')
    expect(state.selectedReasoningEffort.value).toBe('ultra')
    state.setSelectedReasoningEffort('persistent')
    await state.sendMessageToSelectedThread('later', [], [], 'queue')
    expect(state.selectedThreadQueuedMessages.value[0]).toMatchObject({ model, effort: 'persistent' })
    const reopened = useDesktopState()
    await reopened.selectThread('existing-thread')
    expect(reopened.selectedReasoningEffort.value).toBe('persistent')
  })

  it('does not forward unsupported effort levels to a fallback model', async () => {
    installTestWindow()
    const model = 'astra'
    const fallback = 'gpt-5.4-mini'
    gatewayMocks.getSkillsList.mockResolvedValue([])
    gatewayMocks.getCurrentModelConfig.mockResolvedValue({
      model, providerId: 'openai', reasoningEffort: 'max', speedMode: 'standard',
    })
    gatewayMocks.getAvailableModelIds.mockImplementation(async (options: { onReasoningMetadata: (models: unknown[]) => void }) => {
      options.onReasoningMetadata([
        { id: model, defaultReasoningEffort: 'medium', supportedReasoningEfforts: ['medium', 'max'] },
        { id: fallback, defaultReasoningEffort: 'low', supportedReasoningEfforts: ['low', 'medium'] },
      ])
      return [model, fallback]
    })
    gatewayMocks.resumeThread.mockResolvedValue({
      model, modelProvider: 'openai', messages: [], inProgress: false,
      activeTurnId: '', turnIndexByTurnId: {}, hasMoreOlder: false,
    })
    gatewayMocks.startThreadTurn.mockRejectedValueOnce(new Error('Model is not supported')).mockResolvedValueOnce('turn')
    const state = useDesktopState()
    await state.selectThread('fallback-thread')
    await state.sendMessageToSelectedThread('try fallback')
    expect(gatewayMocks.startThreadTurn.mock.calls.map(args => args.slice(3, 5))).toEqual([
      [model, 'max'], [fallback, 'low'],
    ])
    expect(state.selectedReasoningEffort.value).toBe('low')
  })

  it('captures model and Extra High when adding a message to a running thread queue', async () => {
    installTestWindow()
    gatewayMocks.getPendingServerRequests.mockResolvedValue([])
    gatewayMocks.resumeThread.mockResolvedValue(null)
    gatewayMocks.getThreadDetail.mockResolvedValue({
      model: 'gpt-6.1-sol', modelProvider: 'openai', messages: [], inProgress: true,
      activeTurnId: 'turn-1', turnIndexByTurnId: {}, hasMoreOlder: false,
    })
    const state = useDesktopState()
    state.primeSelectedThread('thread-queue')
    await state.loadMessages('thread-queue')
    state.setSelectedReasoningEffort('xhigh')
    await state.sendMessageToSelectedThread('queued request', [], [], 'queue')
    expect(gatewayMocks.setThreadQueueState).toHaveBeenLastCalledWith({
      'thread-queue': [expect.objectContaining({
        text: 'queued request', model: 'gpt-6.1-sol', effort: 'xhigh',
      })],
    }, 'r1')
  })
})

describe('Codex CLI availability', () => {
  it('surfaces a chat runtime error when the app-server bridge cannot find Codex CLI', async () => {
    installTestWindow()
    gatewayMocks.getThreadGroupsPage.mockRejectedValue(new Error('Codex CLI is not available. Install @openai/codex or set CODEXUI_CODEX_COMMAND.'))

    const state = useDesktopState()

    await state.refreshAll({ awaitAncillaryRefreshes: true })

    expect(state.codexCliMissingError.value).toBe('Codex CLI not found. Install @openai/codex or set CODEXUI_CODEX_COMMAND.')
  })

  it('clears a previous Codex CLI missing banner when a later refresh fails for another reason', async () => {
    installTestWindow()
    gatewayMocks.getThreadGroupsPage
      .mockRejectedValueOnce(new Error('Codex CLI is not available. Install @openai/codex or set CODEXUI_CODEX_COMMAND.'))
      .mockRejectedValueOnce(new Error('Connection lost'))

    const state = useDesktopState()

    await state.refreshAll({ awaitAncillaryRefreshes: true })
    expect(state.codexCliMissingError.value).toBe('Codex CLI not found. Install @openai/codex or set CODEXUI_CODEX_COMMAND.')

    await state.refreshAll({ awaitAncillaryRefreshes: true })
    expect(state.error.value).toBe('Connection lost')
    expect(state.codexCliMissingError.value).toBe('')
  })

})

describe('startup request deduplication', () => {
  it('reloads cached thread titles on forced thread refresh', async () => {
    installTestWindow()
    gatewayMocks.getThreadGroupsPage.mockResolvedValue({
      groups: [{ projectName: 'Project', threads: [thread('thread-1', '/tmp/project')] }],
      nextCursor: null,
    })
    gatewayMocks.getThreadTitleCache
      .mockResolvedValueOnce({ titles: {} })
      .mockResolvedValueOnce({ titles: { 'thread-1': 'Imported title' } })

    const state = useDesktopState()
    await state.refreshAll({ includeSelectedThreadMessages: false })
    expect(state.projectGroups.value[0]?.threads[0]?.title).toBe('thread-1')

    await state.refreshAll({ includeSelectedThreadMessages: false, forceThreadRefresh: true })

    expect(gatewayMocks.getThreadTitleCache).toHaveBeenCalledTimes(2)
    expect(state.projectGroups.value[0]?.threads[0]?.title).toBe('Imported title')
  })

  it('reuses a just-loaded thread list during startup refresh bursts', async () => {
    installTestWindow()
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1000)
    gatewayMocks.getThreadGroupsPage.mockResolvedValue({
      groups: [{ projectName: 'Project', threads: [thread('thread-1', '/tmp/project')] }],
      nextCursor: null,
    })

    try {
      const state = useDesktopState()
      await state.refreshAll({ includeSelectedThreadMessages: false })
      await state.refreshAll({ includeSelectedThreadMessages: false })

      expect(gatewayMocks.getThreadGroupsPage).toHaveBeenCalledTimes(1)
    } finally {
      nowSpy.mockRestore()
    }
  })

  it('reuses a just-loaded skills list for the same selected cwd', async () => {
    installTestWindow()
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1000)
    gatewayMocks.getThreadGroupsPage.mockResolvedValue({
      groups: [{ projectName: 'Project', threads: [thread('thread-1', '/tmp/project')] }],
      nextCursor: null,
    })
    gatewayMocks.getAvailableCollaborationModes.mockResolvedValue([{ value: 'default', label: 'Default' }])
    gatewayMocks.getSkillsList.mockResolvedValue([
      {
        name: 'example',
        description: 'Example skill',
        path: '/tmp/project/.agents/skills/example/SKILL.md',
        scope: 'project',
        enabled: true,
      },
    ])
    gatewayMocks.getAccountRateLimits.mockResolvedValue(null)
    gatewayMocks.getCurrentModelConfig.mockResolvedValue({
      model: 'gpt-5.5',
      providerId: '',
      reasoningEffort: 'medium',
      speedMode: 'standard',
    })
    gatewayMocks.getAvailableModelIds.mockResolvedValue(['gpt-5.5'])

    try {
      const state = useDesktopState()
      state.primeSelectedThread('thread-1')
      await state.refreshAll({ includeSelectedThreadMessages: false, awaitAncillaryRefreshes: true })
      await state.refreshAll({ includeSelectedThreadMessages: false, awaitAncillaryRefreshes: true })

      expect(gatewayMocks.getSkillsList).toHaveBeenCalledTimes(1)
      expect(gatewayMocks.getSkillsList).toHaveBeenCalledWith(['/tmp/project'])
    } finally {
      nowSpy.mockRestore()
    }
  })

  it('reuses a just-loaded empty skills list for the same selected cwd', async () => {
    installTestWindow()
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1000)
    gatewayMocks.getThreadGroupsPage.mockResolvedValue({
      groups: [{ projectName: 'Project', threads: [thread('thread-1', '/tmp/project')] }],
      nextCursor: null,
    })
    gatewayMocks.getAvailableCollaborationModes.mockResolvedValue([{ value: 'default', label: 'Default' }])
    gatewayMocks.getSkillsList.mockResolvedValue([])
    gatewayMocks.getAccountRateLimits.mockResolvedValue(null)
    gatewayMocks.getCurrentModelConfig.mockResolvedValue({
      model: 'gpt-5.5',
      providerId: '',
      reasoningEffort: 'medium',
      speedMode: 'standard',
    })
    gatewayMocks.getAvailableModelIds.mockResolvedValue(['gpt-5.5'])

    try {
      const state = useDesktopState()
      state.primeSelectedThread('thread-1')
      await state.refreshAll({ includeSelectedThreadMessages: false, awaitAncillaryRefreshes: true })
      await state.refreshAll({ includeSelectedThreadMessages: false, awaitAncillaryRefreshes: true })

      expect(gatewayMocks.getSkillsList).toHaveBeenCalledTimes(1)
      expect(state.installedSkills.value).toEqual([])
    } finally {
      nowSpy.mockRestore()
    }
  })

  it('bypasses recent thread-list reuse for event-driven thread refreshes', async () => {
    installTestWindow()
    vi.mocked(window.setTimeout).mockImplementation(((callback: TimerHandler) => {
      if (typeof callback === 'function') {
        void Promise.resolve().then(() => callback())
      }
      return 1
    }) as typeof window.setTimeout)
    let notificationHandler: ((notification: { method: string; params?: unknown }) => void) | undefined
    gatewayMocks.subscribeCodexNotifications.mockImplementation((handler) => {
      notificationHandler = handler as typeof notificationHandler
      return vi.fn()
    })
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1000)
    gatewayMocks.getThreadGroupsPage.mockResolvedValue({
      groups: [{ projectName: 'Project', threads: [thread('thread-1', '/tmp/project')] }],
      nextCursor: null,
    })

    try {
      const state = useDesktopState()
      await state.refreshAll({ includeSelectedThreadMessages: false })
      const callsBeforeNotification = gatewayMocks.getThreadGroupsPage.mock.calls.length
      state.startPolling()
      expect(notificationHandler).toBeDefined()
      notificationHandler!({
        method: 'thread/name/updated',
        params: {
          threadId: 'thread-1',
          threadName: 'Updated title',
        },
      })
      await Promise.resolve()
      await Promise.resolve()

      expect(gatewayMocks.getThreadGroupsPage.mock.calls.length).toBeGreaterThan(callsBeforeNotification)
    } finally {
      nowSpy.mockRestore()
    }
  })
})

describe('live error overlay', () => {
  it('shows the default thinking overlay while a selected thread is in progress without activity events', async () => {
    installTestWindow()
    gatewayMocks.getPendingServerRequests.mockResolvedValue([])
    gatewayMocks.resumeThread.mockResolvedValue(null)
    gatewayMocks.getThreadDetail.mockResolvedValue({
      messages: [
        {
          id: 'user-1',
          role: 'user',
          text: 'create todo list app',
          messageType: 'userMessage',
        },
      ],
      inProgress: true,
      activeTurnId: 'turn-1',
      turnIndexByTurnId: {},
      hasMoreOlder: false,
    })

    const state = useDesktopState()
    state.primeSelectedThread('thread-thinking')
    await state.loadMessages('thread-thinking')

    expect(state.selectedLiveOverlay.value).toMatchObject({
      activityLabel: 'Thinking',
      reasoningText: '',
      errorText: '',
    })
  })

  it('keeps a new live error visible when an older persisted turn error exists', async () => {
    installTestWindow()
    let notificationHandler: (notification: { method: string; params?: unknown }) => void = () => {}
    gatewayMocks.subscribeCodexNotifications.mockImplementation((handler) => {
      notificationHandler = handler
      return vi.fn()
    })
    gatewayMocks.getPendingServerRequests.mockResolvedValue([])
    gatewayMocks.resumeThread.mockResolvedValue(null)
    gatewayMocks.getThreadDetail.mockResolvedValue({
      messages: [
        {
          id: 'old-error',
          role: 'system',
          text: 'old persisted failure',
          messageType: 'turnError',
        },
      ],
      inProgress: false,
      activeTurnId: '',
      turnIndexByTurnId: {},
      hasMoreOlder: false,
    })

    const state = useDesktopState()
    state.primeSelectedThread('thread-with-errors')
    await state.loadMessages('thread-with-errors')
    state.startPolling()

    notificationHandler?.({
      method: 'turn/completed',
      params: {
        threadId: 'thread-with-errors',
        turnId: 'new-turn',
        turn: {
          id: 'new-turn',
          status: 'failed',
          error: { message: 'new live failure' },
        },
      },
    })

    expect(state.selectedLiveOverlay.value?.errorText).toBe('new live failure')
  })

  it('suppresses a live error only after that same error has persisted', async () => {
    installTestWindow()
    let notificationHandler: (notification: { method: string; params?: unknown }) => void = () => {}
    gatewayMocks.subscribeCodexNotifications.mockImplementation((handler) => {
      notificationHandler = handler
      return vi.fn()
    })
    gatewayMocks.getPendingServerRequests.mockResolvedValue([])
    gatewayMocks.resumeThread.mockResolvedValue(null)
    gatewayMocks.getThreadDetail.mockResolvedValue({
      messages: [
        {
          id: 'persisted-error',
          role: 'system',
          text: 'same failure',
          messageType: 'turnError',
        },
      ],
      inProgress: false,
      activeTurnId: '',
      turnIndexByTurnId: {},
      hasMoreOlder: false,
    })

    const state = useDesktopState()
    state.primeSelectedThread('thread-with-persisted-error')
    await state.loadMessages('thread-with-persisted-error')
    state.startPolling()

    notificationHandler?.({
      method: 'turn/completed',
      params: {
        threadId: 'thread-with-persisted-error',
        turnId: 'same-turn',
        turn: {
          id: 'same-turn',
          status: 'failed',
          error: { message: 'same failure' },
        },
      },
    })

    expect(state.selectedLiveOverlay.value).toBe(null)
  })
})

describe('provider model selection', () => {
  it('does not overwrite a model chosen while catalog refresh is pending', async () => {
    installTestWindow()
    gatewayMocks.getCurrentModelConfig.mockResolvedValue({ model: 'muse-spark-1.3-contributor-free', providerId: 'opencode_zen', reasoningEffort: 'medium', speedMode: 'standard' })
    let release!: (models: string[]) => void
    gatewayMocks.getAvailableModelIds.mockImplementation(() => new Promise<string[]>(resolve => { release = resolve }))
    const state = useDesktopState()
    state.primeSelectedThread('zen-race')
    state.setSelectedModelId('muse-spark-1.3-contributor-free')
    const refreshing = state.refreshAll({ includeSelectedThreadMessages: false, awaitAncillaryRefreshes: true })
    await vi.waitFor(() => expect(release).toBeTypeOf('function'))
    state.setSelectedModelId('mimo-v2.5-free')
    release(['muse-spark-1.3-contributor-free', 'mimo-v2.5-free'])
    await refreshing
    expect(state.selectedModelId.value).toBe('mimo-v2.5-free')
  })

  it('preserves an explicitly selected next-turn model across thread resume and reload', async () => {
    installTestWindow()
    gatewayMocks.resumeThread.mockResolvedValue({ model: 'muse-spark-1.3-contributor-free', modelProvider: 'opencode_zen', messages: [], inProgress: false, activeTurnId: '', hasMoreOlder: false, turnIndexByTurnId: {} })
    const state = useDesktopState()
    state.primeSelectedThread('zen-persist')
    state.setSelectedModelId('mimo-v2.5-free')
    await state.loadMessages('zen-persist')
    expect(state.selectedModelId.value).toBe('mimo-v2.5-free')
    const reloaded = useDesktopState()
    reloaded.primeSelectedThread('zen-persist')
    await reloaded.loadMessages('zen-persist')
    expect(reloaded.selectedModelId.value).toBe('mimo-v2.5-free')
    gatewayMocks.getCurrentModelConfig.mockResolvedValue({ model: 'muse-spark-1.3-contributor-free', providerId: 'opencode_zen', reasoningEffort: 'medium', speedMode: 'standard' })
    gatewayMocks.getAvailableModelIds.mockResolvedValue(['muse-spark-1.3-contributor-free', 'mimo-v2.5-free'])
    await reloaded.refreshAll({ includeSelectedThreadMessages: false, awaitAncillaryRefreshes: true, providerChanged: true })
    expect(reloaded.selectedModelId.value).toBe('mimo-v2.5-free')
  })

  it('ignores global selected-model localStorage when OpenCode Zen is the active provider', async () => {
    installTestWindow({
      'codex-web-local.selected-model-by-context.v1': JSON.stringify({
        '__new-thread__': 'gpt-5.5',
      }),
      'codex-web-local.selected-model-id.v1': 'gpt-5.5',
    })
    gatewayMocks.getThreadGroupsPage.mockResolvedValue({ groups: [], nextCursor: null })
    gatewayMocks.getAvailableCollaborationModes.mockResolvedValue([{ value: 'default', label: 'Default' }])
    gatewayMocks.getSkillsList.mockResolvedValue([])
    gatewayMocks.getAccountRateLimits.mockResolvedValue(null)
    gatewayMocks.getCurrentModelConfig.mockResolvedValue({
      model: 'big-pickle',
      providerId: 'opencode-zen',
      reasoningEffort: 'medium',
      speedMode: 'standard',
    })
    gatewayMocks.getAvailableModelIds.mockResolvedValue([
      'big-pickle',
      'deepseek-v4-flash-free',
      'ring-2.6-1t-free',
    ])

    const state = useDesktopState()
    await state.refreshAll({ includeSelectedThreadMessages: false, awaitAncillaryRefreshes: true })

    expect(gatewayMocks.getAvailableModelIds).toHaveBeenCalledWith({
      includeProviderModels: true,
      requireProviderModels: true,
      onMetadata: expect.any(Function),
      onReasoningMetadata: expect.any(Function),
      providerId: 'opencode-zen',
    })
    expect(state.availableModelIds.value).toEqual([
      'big-pickle',
      'deepseek-v4-flash-free',
      'ring-2.6-1t-free',
    ])
    expect(state.selectedModelId.value).toBe('big-pickle')
    expect(state.readModelIdForThread('').trim()).toBe('big-pickle')
    expect(JSON.parse(window.localStorage.getItem('codex-web-local.selected-model-by-context.v1') ?? '{}')).toEqual({
      '__new-thread-provider__::opencode-zen': 'big-pickle',
    })
    expect(window.localStorage.getItem('codex-web-local.selected-model-id.v1')).toBe(null)
  })

  it('restores a valid provider-scoped OpenCode Zen selected model from localStorage', async () => {
    installTestWindow({
      'codex-web-local.selected-model-by-context.v1': JSON.stringify({
        '__new-thread-provider__::opencode-zen': 'ring-2.6-1t-free',
      }),
    })
    gatewayMocks.getThreadGroupsPage.mockResolvedValue({ groups: [], nextCursor: null })
    gatewayMocks.getAvailableCollaborationModes.mockResolvedValue([{ value: 'default', label: 'Default' }])
    gatewayMocks.getSkillsList.mockResolvedValue([])
    gatewayMocks.getAccountRateLimits.mockResolvedValue(null)
    gatewayMocks.getCurrentModelConfig.mockResolvedValue({
      model: 'big-pickle',
      providerId: 'opencode-zen',
      reasoningEffort: 'medium',
      speedMode: 'standard',
    })
    gatewayMocks.getAvailableModelIds.mockResolvedValue([
      'big-pickle',
      'deepseek-v4-flash-free',
      'ring-2.6-1t-free',
    ])

    const state = useDesktopState()
    await state.refreshAll({ includeSelectedThreadMessages: false, awaitAncillaryRefreshes: true })

    expect(state.availableModelIds.value).toEqual([
      'big-pickle',
      'deepseek-v4-flash-free',
      'ring-2.6-1t-free',
    ])
    expect(state.selectedModelId.value).toBe('ring-2.6-1t-free')
    expect(state.readModelIdForThread('').trim()).toBe('ring-2.6-1t-free')
    expect(JSON.parse(window.localStorage.getItem('codex-web-local.selected-model-by-context.v1') ?? '{}')).toEqual({
      '__new-thread-provider__::opencode-zen': 'ring-2.6-1t-free',
    })
  })

  it('stores the new-thread Codex model in a provider-scoped slot', async () => {
    installTestWindow({
      'codex-web-local.selected-model-by-context.v1': JSON.stringify({
        '__new-thread-provider__::openrouter-free': 'openrouter/free',
      }),
    })
    gatewayMocks.getThreadGroupsPage.mockResolvedValue({ groups: [], nextCursor: null })
    gatewayMocks.getAvailableCollaborationModes.mockResolvedValue([{ value: 'default', label: 'Default' }])
    gatewayMocks.getSkillsList.mockResolvedValue([])
    gatewayMocks.getAccountRateLimits.mockResolvedValue(null)
    gatewayMocks.getCurrentModelConfig.mockResolvedValue({
      model: 'gpt-5.5',
      providerId: '',
      reasoningEffort: 'medium',
      speedMode: 'standard',
    })
    gatewayMocks.getAvailableModelIds.mockResolvedValue([
      'gpt-5.5',
      'gpt-5.4-mini',
    ])

    const state = useDesktopState()
    await state.refreshAll({ includeSelectedThreadMessages: false, awaitAncillaryRefreshes: true })

    expect(state.selectedModelId.value).toBe('gpt-5.5')
    expect(state.readModelIdForThread('').trim()).toBe('gpt-5.5')
    expect(JSON.parse(window.localStorage.getItem('codex-web-local.selected-model-by-context.v1') ?? '{}')).toEqual({
      '__new-thread-provider__::openrouter-free': 'openrouter/free',
      '__new-thread-provider__::codex': 'gpt-5.5',
    })
  })

  it('drops stale non-Codex selected models from the Codex model list', async () => {
    installTestWindow({
      'codex-web-local.selected-model-by-context.v1': JSON.stringify({
        '__new-thread-provider__::codex': 'big-pickle',
      }),
    })
    gatewayMocks.getThreadGroupsPage.mockResolvedValue({ groups: [], nextCursor: null })
    gatewayMocks.getAvailableCollaborationModes.mockResolvedValue([{ value: 'default', label: 'Default' }])
    gatewayMocks.getSkillsList.mockResolvedValue([])
    gatewayMocks.getAccountRateLimits.mockResolvedValue(null)
    gatewayMocks.getCurrentModelConfig.mockResolvedValue({
      model: 'gpt-5.5',
      providerId: '',
      reasoningEffort: 'medium',
      speedMode: 'standard',
    })
    gatewayMocks.getAvailableModelIds.mockResolvedValue([
      'gpt-5.5',
      'gpt-5.4-mini',
    ])

    const state = useDesktopState()
    await state.refreshAll({ includeSelectedThreadMessages: false, awaitAncillaryRefreshes: true })

    expect(state.availableModelIds.value).toEqual([
      'gpt-5.5',
      'gpt-5.4-mini',
    ])
    expect(state.availableModelIds.value).not.toContain('big-pickle')
    expect(state.selectedModelId.value).toBe('gpt-5.5')
    expect(state.readModelIdForThread('').trim()).toBe('gpt-5.5')
    expect(JSON.parse(window.localStorage.getItem('codex-web-local.selected-model-by-context.v1') ?? '{}')).toEqual({
      '__new-thread-provider__::codex': 'gpt-5.5',
    })
  })

  it('keeps an existing OpenCode Zen thread locked to Zen models after Codex auth becomes active', async () => {
    installTestWindow()
    gatewayMocks.getThreadGroupsPage.mockResolvedValue({
      groups: [{ projectName: 'Project', threads: [thread('legacy-zen-thread', '/tmp/project')] }],
      nextCursor: null,
    })
    gatewayMocks.getAvailableCollaborationModes.mockResolvedValue([{ value: 'default', label: 'Default' }])
    gatewayMocks.getSkillsList.mockResolvedValue([])
    gatewayMocks.getAccountRateLimits.mockResolvedValue(null)
    gatewayMocks.getCurrentModelConfig.mockResolvedValue({
      model: 'gpt-5.4-mini',
      providerId: '',
      reasoningEffort: 'medium',
      speedMode: 'standard',
    })
    gatewayMocks.getAvailableModelIds.mockImplementation(async (options?: { providerId?: string }) => {
      if (options?.providerId === 'opencode-zen') {
        return ['big-pickle', 'ring-2.6-1t-free']
      }
      return ['gpt-5.5', 'gpt-5.4-mini']
    })
    gatewayMocks.resumeThread.mockResolvedValue({
      model: 'gpt-5.4-mini',
      modelProvider: 'opencode_zen',
      messages: [],
      inProgress: false,
      activeTurnId: '',
      hasMoreOlder: false,
      turnIndexByTurnId: {},
    })

    const state = useDesktopState()
    state.primeSelectedThread('legacy-zen-thread')
    await state.loadMessages('legacy-zen-thread')
    await state.refreshAll({ includeSelectedThreadMessages: false, awaitAncillaryRefreshes: true })

    expect(gatewayMocks.getAvailableModelIds).toHaveBeenLastCalledWith({
      includeProviderModels: true,
      requireProviderModels: true,
      onMetadata: expect.any(Function),
      onReasoningMetadata: expect.any(Function),
      providerId: 'opencode-zen',
    })
    expect(state.availableModelIds.value).toEqual([
      'big-pickle',
      'ring-2.6-1t-free',
    ])
    expect(state.selectedModelId.value).toBe('big-pickle')
    expect(state.readModelIdForThread('legacy-zen-thread')).toBe('big-pickle')
    expect(state.readModelIdForThread('')).toBe('gpt-5.4-mini')
  })

  it('loads provider models for a selected provider-backed thread during scheduled refreshes', async () => {
    installTestWindow()
    vi.mocked(window.setTimeout).mockImplementation(((callback: TimerHandler) => {
      if (typeof callback === 'function') {
        void Promise.resolve().then(() => callback())
      }
      return 1
    }) as typeof window.setTimeout)
    gatewayMocks.getThreadGroupsPage.mockResolvedValue({
      groups: [{ projectName: 'Project', threads: [thread('legacy-zen-thread', '/tmp/project')] }],
      nextCursor: null,
    })
    gatewayMocks.getAvailableCollaborationModes.mockResolvedValue([{ value: 'default', label: 'Default' }])
    gatewayMocks.getSkillsList.mockResolvedValue([])
    gatewayMocks.getAccountRateLimits.mockResolvedValue(null)
    gatewayMocks.getCurrentModelConfig.mockResolvedValue({
      model: 'gpt-5.4-mini',
      providerId: '',
      reasoningEffort: 'medium',
      speedMode: 'standard',
    })
    gatewayMocks.getAvailableModelIds.mockImplementation(async (options?: { providerId?: string }) => {
      if (options?.providerId === 'opencode-zen') {
        return ['big-pickle', 'ring-2.6-1t-free']
      }
      return ['gpt-5.5', 'gpt-5.4-mini']
    })
    gatewayMocks.resumeThread.mockResolvedValue({
      model: 'gpt-5.4-mini',
      modelProvider: 'opencode_zen',
      messages: [],
      inProgress: false,
      activeTurnId: '',
      hasMoreOlder: false,
      turnIndexByTurnId: {},
    })

    const state = useDesktopState()
    state.primeSelectedThread('legacy-zen-thread')
    await state.loadMessages('legacy-zen-thread')
    await state.refreshAll({ includeSelectedThreadMessages: false })
    await new Promise<void>((resolve) => globalThis.setTimeout(resolve, 0))

    expect(gatewayMocks.getAvailableModelIds).toHaveBeenLastCalledWith({
      includeProviderModels: true,
      requireProviderModels: true,
      onMetadata: expect.any(Function),
      onReasoningMetadata: expect.any(Function),
      providerId: 'opencode-zen',
    })
    expect(state.availableModelIds.value).toEqual(['big-pickle', 'ring-2.6-1t-free'])
    expect(state.selectedModelId.value).toBe('big-pickle')
  })

  it('captures the active provider when creating a new thread', async () => {
    installTestWindow()
    gatewayMocks.getThreadGroupsPage.mockResolvedValue({ groups: [], nextCursor: null })
    gatewayMocks.getAvailableCollaborationModes.mockResolvedValue([{ value: 'default', label: 'Default' }])
    gatewayMocks.getSkillsList.mockResolvedValue([])
    gatewayMocks.getAccountRateLimits.mockResolvedValue(null)
    gatewayMocks.getCurrentModelConfig.mockResolvedValue({
      model: 'gpt-5.5',
      providerId: '',
      reasoningEffort: 'medium',
      speedMode: 'standard',
    })
    gatewayMocks.getAvailableModelIds.mockResolvedValue(['gpt-5.5', 'gpt-5.4-mini'])
    gatewayMocks.startThread.mockResolvedValue({
      threadId: 'codex-thread',
      model: 'gpt-5.5',
      modelProvider: 'openai',
    })
    gatewayMocks.startThreadTurn.mockResolvedValue('turn-1')
    gatewayMocks.getThreadDetail.mockResolvedValue({
      model: 'gpt-5.5',
      modelProvider: 'openai',
      messages: [
        {
          id: 'assistant-1',
          role: 'assistant',
          text: 'Hi.',
          messageType: 'agentMessage',
        },
      ],
      inProgress: false,
      activeTurnId: '',
      hasMoreOlder: false,
      turnIndexByTurnId: {},
    })

    const state = useDesktopState()
    await state.refreshAll({ includeSelectedThreadMessages: false, awaitAncillaryRefreshes: true })
    await state.sendMessageToNewThread('hi', '/tmp/project')

    expect(gatewayMocks.persistThreadTitle).toHaveBeenCalledWith('codex-thread', 'Hi')
    expect(gatewayMocks.persistThreadTitle).toHaveBeenCalledTimes(1)
    expect(gatewayMocks.startThread).toHaveBeenCalledWith('/tmp/project', 'gpt-5.5')
    expect(gatewayMocks.startThreadTurn).toHaveBeenCalledWith(
      'codex-thread',
      'hi',
      [],
      'gpt-5.5',
      'medium',
      undefined,
      [],
      'default',
    )
    expect(state.readModelIdForThread('codex-thread')).toBe('gpt-5.5')
    expect(state.messages.value.some((message) => (
      message.role === 'user' &&
      message.text === 'hi' &&
      message.messageType === 'userMessage.optimistic'
    ))).toBe(true)

    const modelConfigCallsBeforeLoad = gatewayMocks.getCurrentModelConfig.mock.calls.length
    const availableModelCallsBeforeLoad = gatewayMocks.getAvailableModelIds.mock.calls.length
    await state.loadMessages('codex-thread')
    expect(gatewayMocks.getCurrentModelConfig).toHaveBeenCalledTimes(modelConfigCallsBeforeLoad)
    expect(gatewayMocks.getAvailableModelIds).toHaveBeenCalledTimes(availableModelCallsBeforeLoad)
    expect(state.messages.value.map((message) => `${message.role}:${message.text}`)).toEqual([
      'user:hi',
      'assistant:Hi.',
    ])
  })

  it('refreshes a loaded optimistic thread when completion events arrive', async () => {
    installTestWindow()
    vi.mocked(window.setTimeout).mockImplementation(((callback: TimerHandler) => {
      if (typeof callback === 'function') {
        void Promise.resolve().then(() => callback())
      }
      return 1
    }) as typeof window.setTimeout)
    let notificationHandler: ((notification: { method: string; params?: unknown }) => void) | undefined
    gatewayMocks.subscribeCodexNotifications.mockImplementation((handler) => {
      notificationHandler = handler as typeof notificationHandler
      return vi.fn()
    })
    gatewayMocks.getThreadGroupsPage.mockResolvedValue({ groups: [], nextCursor: null })
    gatewayMocks.getAvailableCollaborationModes.mockResolvedValue([{ value: 'default', label: 'Default' }])
    gatewayMocks.getSkillsList.mockResolvedValue([])
    gatewayMocks.getAccountRateLimits.mockResolvedValue(null)
    gatewayMocks.getCurrentModelConfig.mockResolvedValue({
      model: 'gpt-5.4-mini',
      providerId: '',
      reasoningEffort: 'medium',
      speedMode: 'standard',
    })
    gatewayMocks.getAvailableModelIds.mockResolvedValue(['gpt-5.5', 'gpt-5.4-mini'])
    gatewayMocks.startThread.mockResolvedValue({
      threadId: 'mini-thread',
      model: 'gpt-5.4-mini',
      modelProvider: 'openai',
    })
    gatewayMocks.startThreadTurn.mockResolvedValue('turn-1')
    gatewayMocks.getThreadDetail.mockResolvedValue({
      model: 'gpt-5.4-mini',
      modelProvider: 'openai',
      messages: [
        {
          id: 'user-1',
          role: 'user',
          text: 'hi',
          messageType: 'userMessage',
        },
        {
          id: 'assistant-1',
          role: 'assistant',
          text: 'Hi.',
          messageType: 'agentMessage',
        },
      ],
      inProgress: false,
      activeTurnId: '',
      hasMoreOlder: false,
      turnIndexByTurnId: {},
    })

    const state = useDesktopState()
    await state.refreshAll({ includeSelectedThreadMessages: false, awaitAncillaryRefreshes: true })
    await state.sendMessageToNewThread('hi', '/tmp/project')
    state.startPolling()
    expect(notificationHandler).toBeDefined()
    notificationHandler!({
      method: 'turn/completed',
      params: {
        threadId: 'mini-thread',
        turn: { id: 'turn-1', status: 'completed' },
      },
    })
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()

    expect(gatewayMocks.getThreadDetail).toHaveBeenCalledWith('mini-thread')
    expect(state.messages.value.map((message) => `${message.role}:${message.text}`)).toEqual([
      'user:hi',
      'system:Worked for <1s',
      'assistant:Hi.',
    ])
  })

  it('surfaces selected thread load failures and still refreshes models', async () => {
    installTestWindow()
    gatewayMocks.getThreadGroupsPage.mockResolvedValue({ groups: [], nextCursor: null })
    gatewayMocks.getAvailableCollaborationModes.mockResolvedValue([{ value: 'default', label: 'Default' }])
    gatewayMocks.getSkillsList.mockResolvedValue([])
    gatewayMocks.getAccountRateLimits.mockResolvedValue(null)
    gatewayMocks.getCurrentModelConfig.mockResolvedValue({
      model: 'gpt-5.5',
      providerId: '',
      reasoningEffort: 'medium',
      speedMode: 'standard',
    })
    gatewayMocks.getAvailableModelIds.mockResolvedValue(['gpt-5.5', 'gpt-5.4-mini'])
    gatewayMocks.resumeThread.mockRejectedValue(new Error('thread not found'))

    const state = useDesktopState()
    state.primeSelectedThread('missing-thread')
    await state.refreshAll({
      includeSelectedThreadMessages: true,
      awaitAncillaryRefreshes: true,
    })

    expect(state.selectedLiveOverlay.value?.errorText).toContain('thread not found')
    expect(state.availableModelIds.value).toEqual(['gpt-5.5', 'gpt-5.4-mini'])
    expect(state.selectedModelId.value).toBe('gpt-5.5')

    await state.ensureThreadMessagesLoaded('missing-thread', { silent: true })
    await state.loadMessages('missing-thread')
    expect(gatewayMocks.resumeThread).toHaveBeenCalledTimes(1)
  })
})

describe('findAdjacentThreadId', () => {
  it('selects the next thread after the archived thread', () => {
    const threads = [
      thread('first-thread', '/tmp/project'),
      thread('selected-thread', '/tmp/project'),
      thread('next-thread', '/tmp/project'),
    ]

    expect(findAdjacentThreadId(threads, 'selected-thread')).toBe('next-thread')
  })

  it('falls back to the previous thread when the last thread is archived', () => {
    const threads = [
      thread('previous-thread', '/tmp/project'),
      thread('selected-thread', '/tmp/project'),
    ]

    expect(findAdjacentThreadId(threads, 'selected-thread')).toBe('previous-thread')
  })

  it('returns no fallback when there is no adjacent thread', () => {
    expect(findAdjacentThreadId([thread('selected-thread', '/tmp/project')], 'selected-thread')).toBe('')
  })
})

describe('live thread alerts', () => {
  it('only reports completed turns and new actionable thread requests', async () => {
    installTestWindow()
    const notify = vi.fn()
    let emit: (notification: { method: string; params: unknown }) => void = () => {}
    gatewayMocks.subscribeCodexNotifications.mockImplementationOnce((handler) => {
      emit = handler
      return vi.fn()
    })
    const threadId = 'chat'
    const request = (id: number, method: string) => ({ id, method, params: { threadId } })
    const existing = request(1, 'item/fileChange/requestApproval')
    gatewayMocks.getPendingServerRequests.mockResolvedValueOnce([existing])
    const state = useDesktopState(notify)
    state.startPolling()
    await Promise.resolve()
    for (const params of [
      existing,
      request(2, 'execCommandApproval'),
      request(2, 'execCommandApproval'),
      request(3, 'item/tool/requestUserInput'),
      { id: -10, method: 'codexui/asyncQuestions', params: { threadId, questions: [{ title: 'Choose' }] } },
      request(4, 'unknown'),
      { id: 5, method: 'execCommandApproval', params: {} },
    ]) {
      emit({ method: 'server/request', params })
    }
    for (const status of ['interrupted', 'failed', 'completed']) {
      emit({ method: 'turn/completed', params: { threadId, turn: { id: 'turn', status } } })
    }
    state.stopPolling()
    expect(notify.mock.calls).toEqual([
      [{ threadId, kind: 'approval', id: '2' }],
      [{ threadId, kind: 'response', id: '3' }],
      [{ threadId, kind: 'response', id: '-10' }],
      [{ threadId, kind: 'completed', id: 'turn' }],
    ])
  })
})

describe('thread subagents', () => {
  it('retains a completion during resume, deduplicates replay and isolates background events', async () => {
    installTestWindow()
    let notify: (notification: { method: string; params: unknown }) => void = () => {}
    gatewayMocks.subscribeCodexNotifications.mockImplementation(handler => {
      notify = handler
      return vi.fn()
    })
    gatewayMocks.getPendingServerRequests.mockResolvedValue([])
    const item = { type: 'subAgentActivity', id: 'end', kind: 'completed', agentThreadId: 'child', agentPath: '/root/test' }
    const emit = (threadId: string) => notify({ method: 'item/completed', params: { threadId, turnId: 't', item } })
    gatewayMocks.resumeThread.mockImplementationOnce(async () => {
      emit('parent')
      return {
        messages: [], inProgress: true, activeTurnId: 't', turnIndexByTurnId: { t: 0 },
        agentEvents: [{ key: 'start', turnId: 't', threadId: 'child', action: 'Started', status: 'Started' }],
      }
    })
    const state = useDesktopState()
    state.primeSelectedThread('parent')
    state.startPolling()
    await state.loadMessages('parent')
    expect(state.selectedSubagents.value[0].status).toBe('Completed')
    emit('parent')
    emit('other')
    expect(state.selectedSubagents.value[0].events).toHaveLength(2)
    state.primeSelectedThread('empty')
    expect(state.selectedSubagents.value).toEqual([])
    state.stopPolling()
  })
})

describe('composer delivery acknowledgement', () => {
  it.each([false, true])('reports a rejected send without replaying it (running=%s)', async (inProgress) => {
    installTestWindow()
    const detail = {
      model: 'gpt-6.1-sol', modelProvider: 'openai', messages: [], inProgress,
      activeTurnId: inProgress ? 'turn-1' : '', turnIndexByTurnId: {}, hasMoreOlder: false,
    }
    gatewayMocks.getThreadDetail.mockResolvedValue(detail)
    gatewayMocks.resumeThread.mockResolvedValue(detail)
    gatewayMocks.startThreadTurn.mockRejectedValueOnce(new Error('send rejected'))
    const state = useDesktopState()
    state.primeSelectedThread('existing')
    await state.loadMessages('existing')
    expect(await state.sendMessageToSelectedThread('test')).toBe(false)
    expect(gatewayMocks.startThreadTurn).toHaveBeenCalledTimes(1)
    expect(state.error.value).toBe('send rejected')
  })

  it('does not send a failed tool reply as a second standalone request', async () => {
    installTestWindow()
    gatewayMocks.getPendingServerRequests.mockResolvedValueOnce([{
      id: 1, method: 'item/tool/requestUserInput',
      params: { threadId: 'existing', questions: [{ id: 'confirm' }] },
    }])
    gatewayMocks.replyToServerRequest.mockRejectedValueOnce(new Error('reply failed'))
    const state = useDesktopState()
    state.primeSelectedThread('existing')
    state.startPolling()
    await Promise.resolve()
    expect(await state.sendMessageToSelectedThread('answer')).toBe(false)
    expect(gatewayMocks.replyToServerRequest).toHaveBeenCalledTimes(1)
    expect(gatewayMocks.startThreadTurn).not.toHaveBeenCalled()
  })

  it('returns the created thread immediately and removes the optimistic row after a failed turn', async () => {
    installTestWindow()
    gatewayMocks.startThread.mockResolvedValueOnce({ threadId: 'new', model: 'gpt-6.1-sol' })
    gatewayMocks.persistThreadTitle.mockResolvedValue(undefined)
    let reject!: (error: Error) => void
    gatewayMocks.startThreadTurn.mockReturnValueOnce(new Promise((_, fail) => { reject = fail }))
    const state = useDesktopState()
    const started = await state.sendMessageToNewThread('new message', '/tmp/project')
    expect(started?.threadId).toBe('new')
    expect(state.messages.value.some(message => message.text === 'new message')).toBe(true)
    reject(new Error('send failed'))
    expect(await started?.accepted).toBe(false)
    expect(state.messages.value.some(message => message.text === 'new message')).toBe(false)
    expect(state.error.value).toBe('send failed')
    expect(gatewayMocks.startThreadTurn).toHaveBeenCalledTimes(1)
  })
})

describe('backend-owned message queues', () => {
  const row = (id: string) => ({
    id, text: id, imageUrls: [], skills: [], fileAttachments: [], collaborationMode: 'default' as const,
  })
  const refresh = { includeSelectedThreadMessages: false }
  beforeEach(() => {
    installTestWindow()
    gatewayMocks.getPendingServerRequests.mockResolvedValue([])
    gatewayMocks.subscribeCodexNotifications.mockReturnValue(vi.fn())
    gatewayMocks.getThreadGroupsPage.mockResolvedValue({
      groups: [{ projectName: 'Project', threads: [thread('chat', '/tmp/project')] }],
      nextCursor: 'next-page',
    })
    gatewayMocks.resumeThread.mockResolvedValue(null)
    gatewayMocks.getThreadDetail.mockResolvedValue({
      messages: [], inProgress: true, activeTurnId: 'running', turnIndexByTurnId: {}, hasMoreOlder: false,
    })
  })

  it('keeps queue ownership after a failed delete for both edit and steer', async () => {
    const message = row('owned')
    gatewayMocks.getThreadQueueState.mockResolvedValueOnce(snapshot({ chat: [message] }))
    gatewayMocks.setThreadQueueState.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'))
    const state = useDesktopState()
    state.primeSelectedThread('chat')
    await state.refreshAll(refresh)
    const edit = vi.fn(() => true)
    await state.takeQueuedMessage('owned', edit)
    await state.steerQueuedMessage('owned')
    expect(edit).not.toHaveBeenCalled()
    expect(gatewayMocks.startThreadTurn).not.toHaveBeenCalled()
    expect(state.selectedThreadQueuedMessages.value).toEqual([message])
    expect(composerRecovery.unconfirmed('chat')).toEqual([])
  })

  it('recovers the dequeued message manually if navigation interrupts a delayed delete', async () => {
    gatewayMocks.getThreadQueueState.mockResolvedValueOnce(snapshot({ chat: [row('moving')] }))
    let saved!: () => void
    gatewayMocks.setThreadQueueState.mockReturnValueOnce(new Promise<string>(resolve => { saved = () => resolve('r2') }))
    const state = useDesktopState()
    state.primeSelectedThread('chat')
    await state.refreshAll(refresh)
    const sending = state.steerQueuedMessage('moving')
    state.primeSelectedThread('another')
    saved()
    await sending
    expect(gatewayMocks.startThreadTurn).not.toHaveBeenCalled()
    expect(composerRecovery.unconfirmed('another')).toEqual([])
    const [copy] = composerRecovery.unconfirmed('chat')
    expect(copy.draft.text).toBe('moving')
    composerRecovery.remove('chat', copy)
  })

  it('recovers an unacknowledged steer with the original attachments', async () => {
    const message = { ...row('image'), imageUrls: ['/file.png'] }
    gatewayMocks.getThreadQueueState.mockResolvedValueOnce(snapshot({ chat: [message] }))
    gatewayMocks.resumeThread.mockResolvedValue({ messages: [], model: 'gpt-6.1-sol', modelProvider: 'openai' })
    gatewayMocks.startThreadTurn.mockResolvedValueOnce('')
    const state = useDesktopState()
    state.primeSelectedThread('chat')
    await state.refreshAll(refresh)
    await state.steerQueuedMessage('image')
    expect(gatewayMocks.startThreadTurn).toHaveBeenCalledTimes(1)
    expect(state.selectedThreadQueuedMessages.value).toEqual([])
    const [copy] = composerRecovery.unconfirmed('chat')
    expect(copy.draft.imageUrls).toEqual(['/file.png'])
    composerRecovery.remove('chat', copy)
  })

  it('does not turn a confirmed write into a failed send after polling restarts', async () => {
    let saved!: () => void
    gatewayMocks.setThreadQueueState.mockReturnValueOnce(new Promise<string>(resolve => { saved = () => resolve('r2') }))
    const state = useDesktopState()
    state.primeSelectedThread('chat')
    await state.refreshAll()
    const result = state.sendMessageToSelectedThread('queued', [], [], 'queue')
    await vi.waitFor(() => expect(gatewayMocks.setThreadQueueState).toHaveBeenCalledTimes(1))
    state.stopPolling()
    saved()
    expect(await result).toBe(true)
    expect(state.selectedThreadQueuedMessages.value).toEqual([])
  })

  it('acknowledges turn/start without blocking on the history read', async () => {
    const state = useDesktopState()
    state.primeSelectedThread('chat')
    gatewayMocks.resumeThread.mockResolvedValue({ messages: [], model: 'gpt-6.1-sol', modelProvider: 'openai' })
    gatewayMocks.startThreadTurn.mockResolvedValueOnce('accepted')
    let finish!: (data: unknown) => void
    gatewayMocks.getThreadDetail.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const accepted = vi.fn()
    const result = state.sendMessageToSelectedThread('send').then(accepted)
    try {
      await vi.waitFor(() => expect(accepted).toHaveBeenCalledWith(true))
      expect(gatewayMocks.getThreadDetail).toHaveBeenCalledTimes(1)
    } finally {
      finish({ messages: [], turnIndexByTurnId: {}, hasMoreOlder: false })
      await result
    }
  })

  it('resets the local cache on restart and ignores an earlier account response', async () => {
    let finish!: (data: unknown) => void
    gatewayMocks.getThreadQueueState
      .mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
      .mockResolvedValueOnce(snapshot({ chat: [row('current')] }))
    const state = useDesktopState()
    state.primeSelectedThread('chat')
    const stale = state.refreshAll(refresh)
    state.stopPolling()
    state.startPolling()
    await state.refreshAll(refresh)
    finish(snapshot({ chat: [row('previous')] }))
    await stale
    expect(state.selectedThreadQueuedMessages.value).toEqual([row('current')])
    expect(gatewayMocks.getThreadQueueState).toHaveBeenCalledTimes(2)
    state.stopPolling()
    expect(state.selectedThreadQueuedMessages.value).toEqual([])
    expect(gatewayMocks.setThreadQueueState).not.toHaveBeenCalled()
  })

  it('retries failed reads before enqueueing and keeps queues outside the first page', async () => {
    gatewayMocks.getThreadQueueState
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new Error('still offline'))
      .mockResolvedValueOnce(snapshot({ chat: [row('first')], hidden: [row('keep')] }))
    const state = useDesktopState()
    state.primeSelectedThread('chat')
    await state.refreshAll()
    expect(await state.sendMessageToSelectedThread('next', [], [], 'queue')).toBe(false)
    expect(gatewayMocks.setThreadQueueState).not.toHaveBeenCalled()
    await state.refreshAll({ ...refresh, forceThreadRefresh: true })
    expect(gatewayMocks.setThreadQueueState).not.toHaveBeenCalled()
    await state.loadMessages('chat')
    expect(await state.sendMessageToSelectedThread('next', [], [], 'queue')).toBe(true)
    expect(gatewayMocks.getThreadQueueState).toHaveBeenCalledTimes(3)
    expect(gatewayMocks.setThreadQueueState).toHaveBeenCalledWith({
      chat: [row('first'), expect.objectContaining({ text: 'next' })], hidden: [row('keep')],
    }, 'r1')
  })

  it('ignores a stale turn refresh after local edits, writes in order and permits explicit emptying', async () => {
    const initial = { chat: [row('first'), row('second')] }
    let finish!: (data: unknown) => void
    gatewayMocks.getThreadQueueState.mockResolvedValueOnce(snapshot(initial))
      .mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    let saved!: () => void
    gatewayMocks.setThreadQueueState.mockReturnValueOnce(new Promise<string>(resolve => { saved = () => resolve('r2') }))
    const state = useDesktopState()
    await state.refreshAll(refresh)
    state.startPolling()
    const emit = gatewayMocks.subscribeCodexNotifications.mock.calls[0][0]
    for (const threadId of ['chat', 'another']) {
      emit({ method: 'turn/completed', params: { threadId, turn: { id: 't', status: 'completed' } } })
    }
    expect(gatewayMocks.getThreadQueueState).toHaveBeenCalledTimes(2)
    state.reorderQueuedMessage('second', 'first')
    state.removeQueuedMessage('first')
    expect(gatewayMocks.setThreadQueueState).toHaveBeenCalledTimes(1)
    expect(gatewayMocks.setThreadQueueState).toHaveBeenCalledWith({ chat: [row('second'), row('first')] }, 'r1')
    saved()
    finish(snapshot(initial))
    await vi.waitFor(() => expect(gatewayMocks.setThreadQueueState).toHaveBeenCalledTimes(2))
    expect(state.selectedThreadQueuedMessages.value).toEqual([row('second')])
    state.removeQueuedMessage('second')
    expect(gatewayMocks.setThreadQueueState).toHaveBeenLastCalledWith({}, 'r2')
    state.stopPolling()
  })

  it('reloads a concurrent change without replaying the rejected write', async () => {
    gatewayMocks.getThreadQueueState.mockResolvedValueOnce(snapshot({ chat: [row('original')] }))
      .mockResolvedValueOnce(snapshot({ chat: [row('external')] }, 'new'))
    gatewayMocks.setThreadQueueState.mockResolvedValueOnce(null)
    const state = useDesktopState()
    state.primeSelectedThread('chat')
    await state.refreshAll()
    expect(await state.sendMessageToSelectedThread('stale', [], [], 'queue')).toBe(false)
    await vi.waitFor(() => expect(state.selectedThreadQueuedMessages.value).toEqual([row('external')]))
    expect(gatewayMocks.setThreadQueueState).toHaveBeenCalledTimes(1)
    await state.removeQueuedMessage('external')
    expect(gatewayMocks.setThreadQueueState).toHaveBeenLastCalledWith({}, 'new')
  })

  it('restores the last confirmed state and reports a failed enqueue', async () => {
    gatewayMocks.getThreadQueueState.mockResolvedValueOnce(snapshot({ chat: [row('keep')] }))
    gatewayMocks.setThreadQueueState.mockRejectedValueOnce(new Error('offline'))
    const state = useDesktopState()
    state.primeSelectedThread('chat')
    await state.refreshAll()
    expect(await state.sendMessageToSelectedThread('retry', [], [], 'queue')).toBe(false)
    expect(state.selectedThreadQueuedMessages.value).toEqual([row('keep')])
    expect(state.queueError.value).toBeTruthy()
  })
})
