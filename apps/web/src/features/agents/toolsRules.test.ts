import { describe, expect, it } from 'vitest'
import { appendTool, isAddToolKey } from './toolsRules'

describe('appendTool', () => {
  it('adiciona a ferramenta sem espaços nas pontas', () => {
    expect(appendTool(['Read'], '  Bash ')).toEqual(['Read', 'Bash'])
  })

  it('ignora repetida e vazia', () => {
    expect(appendTool(['Read'], 'Read')).toBeNull()
    expect(appendTool(['Read'], '   ')).toBeNull()
  })
})

describe('isAddToolKey', () => {
  it('Enter e vírgula fecham o chip; outras teclas digitam', () => {
    expect(isAddToolKey('Enter')).toBe(true)
    expect(isAddToolKey(',')).toBe(true)
    expect(isAddToolKey('a')).toBe(false)
    expect(isAddToolKey('Tab')).toBe(false)
  })
})
