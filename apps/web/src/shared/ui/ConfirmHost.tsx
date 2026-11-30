import { useState } from 'react'
import { Button } from './Button'
import { useConfirmStore } from './confirmStore'
import { Modal } from './Modal'

export function ConfirmHost() {
  const request = useConfirmStore((state) => state.request)
  const settle = useConfirmStore((state) => state.settle)
  const [last, setLast] = useState(request)
  if (request !== null && request !== last) setLast(request)
  const shown = request ?? last

  return (
    <Modal
      open={request !== null}
      onClose={() => {
        settle('cancel')
      }}
      title={shown?.title ?? ''}
      className="max-w-md"
    >
      <div className="flex flex-col gap-2 px-6 pt-2 pb-5 text-[13px]">
        <p className="text-text-2 whitespace-pre-line">{shown?.message}</p>
        {shown?.details !== undefined && <p className="text-text-3 text-xs">{shown.details}</p>}
      </div>
      <div className="flex justify-end gap-2 px-6 pb-5">
        {shown?.hideCancel !== true && (
          <Button
            variant="ghost"
            data-autofocus
            onClick={() => {
              settle('cancel')
            }}
          >
            {shown?.cancelLabel ?? 'Cancelar'}
          </Button>
        )}
        {shown?.extraLabel !== undefined && (
          <Button
            variant="secondary"
            onClick={() => {
              settle('extra')
            }}
          >
            {shown.extraLabel}
          </Button>
        )}
        <Button
          variant={shown?.tone === 'neutral' ? 'primary' : 'danger'}
          data-autofocus={shown?.hideCancel === true ? true : undefined}
          onClick={() => {
            settle('confirm')
          }}
        >
          {shown?.confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}
