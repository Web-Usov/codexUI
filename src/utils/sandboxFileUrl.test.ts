import { describe, expect, it } from 'vitest'
import { sandboxFileUrlToPath } from './sandboxFileUrl'

describe('sandbox host-file URL normalization', () => {
  it.each([
    ['sandbox:/mnt/data/Uhome-PC.ps1', '/mnt/data/Uhome-PC.ps1'],
    ['sandbox:/mnt/data/отчёт (итог).pdf', '/mnt/data/отчёт (итог).pdf'],
    ['sandbox:/mnt/data/%D1%84%D0%B0%D0%B9%D0%BB%20%231.zip', '/mnt/data/файл #1.zip'],
    ['SANDBOX:/mnt/data/image.png', '/mnt/data/image.png'],
    ['sandbox:/mnt/data/100%done.txt', '/mnt/data/100%done.txt'],
    ['sandbox:/mnt/data/literal%2520name.txt', '/mnt/data/literal%20name.txt'],
  ])('resolves %s without losing filename characters', (input, expected) => {
    expect(sandboxFileUrlToPath(input)).toBe(expected)
  })

  it.each(['sandbox:relative.txt', 'sandbox://other-host/file.txt', 'sandbox:///mnt/data/file.txt', 'sandbox:/', 'sandbox:/mnt/data/a.txt\nextra', 'https://example.com/file.txt', 'file:///mnt/data/file.txt', '/mnt/data/file.txt', 'javascript:alert(1)'])('leaves other URL forms to their existing handlers: %s', input => {
    expect(sandboxFileUrlToPath(input)).toBeNull()
  })
})
