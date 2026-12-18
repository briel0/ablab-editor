import { useStore } from '../../store'
import { MODEL_BY_ID } from '../../catalog/catalog'
import { focusSelected } from '../../actions'
import { t } from '../../i18n'
import { countBlocks } from '../ast'

// Under the small stage in the Programar tab: only the objects that have
// blocks (a world can have 300 objects; most never get any). Static images
// only: the catalog thumbnail, or the part's color.
export default function ActorList() {
  const scripts = useStore((s) => s.scripts)
  const objects = useStore((s) => s.objects)
  const order = useStore((s) => s.order)
  const selectedId = useStore((s) => s.selectedId)
  const picking = useStore((s) => !!s.picking)
  const ids = order.filter((id) => scripts[id]?.length)

  const open = (id: string) => {
    useStore.getState().select(id)
    focusSelected()
  }

  return (
    <aside className="actors">
      {picking ? (
        <p className="actors-pick">{t('🎯 Clique no objeto que o bloco vai usar. (Esc cancela)')}</p>
      ) : (
        <h2>{t('Objetos com blocos')}</h2>
      )}
      {!ids.length && <p className="hint">{t('Nenhum ainda. Clique num objeto no mundo e arraste blocos para ele.')}</p>}
      <div className="actor-grid">
        {ids.map((id) => {
          const o = objects[id]
          const thumb = o.kind === 'model' ? MODEL_BY_ID.get(o.modelId ?? '')?.thumb : null
          return (
            <button key={id} className={id === selectedId ? 'actor on' : 'actor'} onClick={() => open(id)} title={o.name}>
              {thumb ? <img src={thumb} alt="" width={48} height={48} /> : <span className="actor-color" style={{ background: o.color }} />}
              <span className="actor-name">{o.name}</span>
              <span className="actor-count">{t(countBlocks(scripts[id]) === 1 ? '{n} bloco' : '{n} blocos', { n: countBlocks(scripts[id]) })}</span>
            </button>
          )
        })}
      </div>
    </aside>
  )
}
