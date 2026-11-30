import { describe, expect, it } from 'vitest'
import { isFlowElement } from './useHotkeys'

describe('isFlowElement', () => {
  it('reconhece nó e aresta do canvas, que tratam o Esc sozinhos', () => {
    document.body.innerHTML =
      '<div class="react-flow__node"><span id="a"></span></div><div class="react-flow__edge"><i id="b"></i></div><p id="c"></p>'
    expect(isFlowElement(document.getElementById('a'))).toBe(true)
    expect(isFlowElement(document.getElementById('b'))).toBe(true)
    expect(isFlowElement(document.getElementById('c'))).toBe(false)
    expect(isFlowElement(null)).toBe(false)
  })
})
