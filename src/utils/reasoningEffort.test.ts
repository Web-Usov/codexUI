import { expect, it } from 'vitest'
import { reasoningOptionsForModel, resolveReasoningEffort } from './reasoningEffort'

it('uses only advertised efforts in catalog order, including future options', () => {
  const metadata = {
    id: 'astra', defaultReasoningEffort: 'missing',
    supportedReasoningEfforts: ['medium', 'xhigh', 'max', 'ultra', 'persistent', 'future-mode'],
  }
  expect(reasoningOptionsForModel(metadata).map(o => o.label)).toEqual([
    'Medium', 'Extra high', 'Max', 'Ultra', 'Persistent', 'Future mode',
  ])
  expect(resolveReasoningEffort('future-mode', metadata)).toBe('future-mode')
  expect(resolveReasoningEffort('low', metadata)).toBe('medium')
})

it('limits models without capabilities to legacy choices', () => {
  expect(reasoningOptionsForModel().map(o => o.value)).toEqual(['none', 'minimal', 'low', 'medium', 'high', 'xhigh'])
  expect(resolveReasoningEffort('persistent', {
    id: 'unknown', defaultReasoningEffort: 'persistent', supportedReasoningEfforts: [],
  })).toBe('medium')
})
