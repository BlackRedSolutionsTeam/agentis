import { Button } from '@/shared/ui/Button'
import { Modal } from '@/shared/ui/Modal'

const GROUPS: { title: string; items: [string, string][] }[] = [
  {
    title: 'Geral',
    items: [
      ['⌘S', 'Salvar agora'],
      ['⌘E', 'Exportar .zip ou .agent'],
      ['⇧⌘S', 'Salvar um arquivo .agent'],
      ['⌘O', 'Importar .agent'],
      ['⌘Z / ⇧⌘Z', 'Desfazer e refazer'],
      ['⌘\\', 'Mostrar ou ocultar o painel'],
      ['⌘/ ou ?', 'Esta folha de atalhos'],
      ['Esc', 'Fecha a camada mais alta'],
    ],
  },
  {
    title: 'Canvas',
    items: [
      ['A', 'Criar agente'],
      ['S', 'Criar skill'],
      ['C', 'Ligar skill ao agente selecionado'],
      ['⌘D', 'Duplicar seleção'],
      ['⌫ ou Delete', 'Excluir seleção'],
      ['⌘A', 'Selecionar tudo'],
      ['L', 'Organizar'],
      ['F ou ⌘0', 'Ajustar à tela'],
      ['⌘+ / ⌘-', 'Aproximar e afastar'],
      ['Espaço + arrastar', 'Mover o canvas'],
      ['Arrastar do círculo', 'Ligar agente a skill'],
    ],
  },
]

interface ShortcutsSheetProps {
  open: boolean
  onClose: () => void
}

export function ShortcutsSheet({ open, onClose }: ShortcutsSheetProps) {
  return (
    <Modal open={open} onClose={onClose} title="Atalhos de teclado" className="max-w-xl">
      <div className="grid grid-cols-2 gap-6 px-6 py-4">
        {GROUPS.map((group) => (
          <section key={group.title}>
            <h3 className="text-text-3 mb-2 font-mono text-[11px] font-medium tracking-[0.04em] uppercase">
              {group.title}
            </h3>
            <dl className="flex flex-col gap-1.5">
              {group.items.map(([keys, label]) => (
                <div key={keys} className="flex items-baseline justify-between gap-3 text-[13px]">
                  <dt className="text-text-2">{label}</dt>
                  <dd>
                    <kbd className="bg-surface-3 border-border rounded border px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap">
                      {keys}
                    </kbd>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <div className="flex justify-end px-6 pb-5">
        <Button variant="secondary" data-autofocus onClick={onClose}>
          Fechar
        </Button>
      </div>
    </Modal>
  )
}
