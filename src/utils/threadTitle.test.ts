import { expect, it } from 'vitest'
import { makeThreadTitle } from './threadTitle'

it('extracts the request without greetings, formatting or attachment paths', () => {
  expect(makeThreadTitle('Привет!\nДавай, пожалуйста, исправим **Markdown** в [чате](https://example.org). Ещё вопрос.')).toBe('Исправим Markdown в чате')
  expect(makeThreadTitle('# Files mentioned by the user:\n/private/a\n# My request for Codex:\nCan you please repair iOS login?')).toBe('Repair iOS login')
  expect(makeThreadTitle('iOS login')).toBe('iOS login')
  expect(makeThreadTitle('Проверь https://example.org/path?a=1')).toBe('Проверь example.org')
  expect(makeThreadTitle('  ')).toBe('')
})

it('bounds title length without splitting emoji', () => {
  expect(makeThreadTitle('💡'.repeat(90))).toBe('💡'.repeat(55) + '…')
  expect(makeThreadTitle('Проверить авторизацию и исправить отображение длинных названий')).toBe('Проверить авторизацию и исправить отображение длинных…')
})
