import { render, screen } from '@testing-library/react'
import { MotionConfig } from 'motion/react'
import { describe, expect, it } from 'vitest'
import { createWorkspace } from '@agentis/core'
import { createTestContext } from '@agentis/core/testing'
import { ImportDialog } from './ImportDialog'
import type { PendingImport } from './importTypes'

function pendingOf(migratedFrom: number | null): PendingImport {
  const created = createWorkspace('Time', createTestContext())
  if (!created.ok) throw new Error('workspace')
  return { text: '', byteLength: 0, workspace: created.value, migratedFrom }
}

function renderDialog(pending: PendingImport) {
  return render(
    <MotionConfig reducedMotion="always">
      <ImportDialog
        pending={pending}
        currentName="Atual"
        onConfirm={() => Promise.resolve()}
        onCancel={() => undefined}
      />
    </MotionConfig>,
  )
}

describe('ImportDialog', () => {
  it('arquivo antigo diz que foi atualizado e que as opções voltaram ao padrão', () => {
    renderDialog(pendingOf(2))
    expect(
      screen.getByText(
        'Este arquivo é de uma versão antiga e foi atualizado. As opções de exportação voltaram ao padrão: despacho central, quadro ligado, profundidade 5.',
      ),
    ).toBeTruthy()
    expect(screen.getByText('Versão do arquivo: 2')).toBeTruthy()
  })

  it('arquivo atual não mostra o aviso e informa a versão atual', () => {
    renderDialog(pendingOf(null))
    expect(screen.queryByText(/versão antiga/)).toBeNull()
    expect(screen.getByText(/^Versão do arquivo: \d+$/)).toBeTruthy()
  })

  it('as estatísticas ficam em 2 colunas no celular e 4 a partir de 640 px', () => {
    const { container } = renderDialog(pendingOf(null))
    const grid = container.ownerDocument.querySelector('.grid-cols-2')
    expect(grid?.className).toContain('sm:grid-cols-4')
  })
})
