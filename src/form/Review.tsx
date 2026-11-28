import { STEPS, displayValue, isVisible, type Answers } from './schema'

/** Read-only summary of every answer, grouped by section. */
export function ReviewSummary({ answers, onEdit }: { answers: Answers; onEdit?: (stepIndex: number) => void }) {
  return (
    <div className="divide-y divide-line">
      {STEPS.map((step, i) => {
        const rows = step.fields
          .filter((f) => f.type !== 'files' || onEdit) // admin view renders files separately
          .filter((f) => isVisible(f, answers))
          .map((f) => ({ f, v: displayValue(f, answers[step.id]) }))
        return (
          <section key={step.id} className="py-6 first:pt-0 last:pb-0" aria-labelledby={`rv-${step.id}`}>
            <div className="mb-4 flex items-center justify-between gap-4">
              <h2 id={`rv-${step.id}`} className="flex items-baseline gap-3 text-lg font-semibold tracking-tight">
                <span className="font-mono text-xs font-normal text-muted">{String(i + 1).padStart(2, '0')}</span>
                {step.title}
              </h2>
              {onEdit && (
                <button type="button" className="btn-secondary btn-sm" onClick={() => onEdit(i)} aria-label={`Edit ${step.title}`}>
                  Edit
                </button>
              )}
            </div>
            <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
              {rows.map(({ f, v }) => (
                <div key={f.id} className={f.type === 'textarea' || f.type === 'feature-details' || f.type === 'checkboxes' ? 'sm:col-span-2' : ''}>
                  <dt className="text-[13px] text-muted">{f.label}</dt>
                  <dd className="mt-1 text-[15px] break-words whitespace-pre-wrap">
                    {v === null ? (
                      <span className="text-neutral-400">—</span>
                    ) : Array.isArray(v) ? (
                      f.type === 'feature-details' ? (
                        <ul className="space-y-1.5">{v.map((x) => <li key={x}>{x}</li>)}</ul>
                      ) : (
                        <ul className="flex flex-wrap gap-1.5">
                          {v.map((x) => (
                            <li key={x} className="rounded-full bg-wash px-3 py-1 text-sm">{x}</li>
                          ))}
                        </ul>
                      )
                    ) : (
                      v
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )
      })}
    </div>
  )
}
