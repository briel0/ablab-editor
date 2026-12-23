import { useEffect, useRef, useState } from 'react'
import { useStore } from '../../store'
import { t } from '../../i18n'
import { newBlockId, VAR_NAME_MAX } from '../ast'

/** What the window is for. */
export type VariableAsk = { kind: 'new' } | { kind: 'rename'; id: string } | { kind: 'delete'; id: string; blocks: number }

// Native <dialog>, like "Salvar": Esc closes it and keeps the focus inside.
export default function VariableDialog({ ask, onClose, onDelete }: { ask: VariableAsk; onClose: () => void; onDelete: (id: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const current = useStore((s) => (ask.kind === 'new' ? undefined : s.variables.find((v) => v.id === ask.id)))
  const [name, setName] = useState(current?.name ?? '')
  const [taken, setTaken] = useState(false)
  useEffect(() => dialog.current!.showModal(), [])

  const submit = () => {
    if (ask.kind === 'delete') return onDelete(ask.id)
    const { variables, setVariables } = useStore.getState()
    const clean = name.trim().slice(0, VAR_NAME_MAX)
    if (ask.kind === 'new') setVariables([...variables, { id: newBlockId(), name: clean, value: 0, visible: true }])
    else setVariables(variables.map((v) => (v.id === ask.id ? { ...v, name: clean } : v)))
  }

  return (
    <dialog ref={dialog} className="save-dialog" aria-labelledby="variable-title" onClose={onClose}>
      <form
        method="dialog"
        onSubmit={(e) => {
          const clean = name.trim().toLowerCase()
          const repeated = useStore.getState().variables.some((v) => v.name.toLowerCase() === clean && v.id !== current?.id)
          if (ask.kind !== 'delete' && (!clean || repeated)) {
            e.preventDefault()
            setTaken(repeated)
            return
          }
          submit()
        }}
      >
        <h2 id="variable-title">
          {ask.kind === 'new' && t('Nome da nova variável')}
          {ask.kind === 'rename' && t('Novo nome da variável')}
          {ask.kind === 'delete' && t('Apagar a variável {name}?', { name: current?.name ?? '' })}
        </h2>
        {ask.kind === 'delete' ? (
          <p className="hint">{ask.blocks === 0 && t('Nenhum bloco usa ela.')}
            {ask.blocks === 1 && t('O bloco que usa ela também será apagado.')}
            {ask.blocks > 1 && t('Os {n} blocos que usam ela também serão apagados.', { n: ask.blocks })}</p>
        ) : (
          <>
            <input
              aria-label={t('Nome da variável')}
              value={name}
              maxLength={VAR_NAME_MAX}
              placeholder={t('pontos')}
              spellCheck={false}
              autoFocus
              onChange={(e) => {
                setName(e.target.value)
                setTaken(false)
              }}
              onKeyDown={(e) => e.key !== 'Escape' && e.stopPropagation()}
            />
            <p className="hint" role="alert">{taken ? t('Já existe uma variável com esse nome.') : '\u00a0'}</p>
          </>
        )}
        <div className="save-dialog-buttons">
          <button type="button" onClick={() => dialog.current!.close()}>
            {t('Cancelar')}
          </button>
          <button type="submit" className="primary">
            {ask.kind === 'delete' ? t('Apagar') : t('OK')}
          </button>
        </div>
      </form>
    </dialog>
  )
}
