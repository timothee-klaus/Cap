import { useEffect, useRef, type FormEvent, type ReactNode } from 'react'
import { Modal } from './Modal'
import { Icon } from './Icon'

type Props = {
  title: string
  steps: string[]
  step: number
  setStep: (step: number) => void
  heading: string
  hint: string
  summary: string
  saveLabel: string
  onClose: () => void
  onSave: () => void
  children: ReactNode
}
export function FormJourney({
  title,
  steps,
  step,
  setStep,
  heading,
  hint,
  summary,
  saveLabel,
  onClose,
  onSave,
  children,
}: Props) {
  const formRef = useRef<HTMLFormElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const previousStep = useRef(step)
  useEffect(() => {
    if (previousStep.current !== step) headingRef.current?.focus()
    previousStep.current = step
  }, [step])
  const last = step === steps.length - 1
  function save() {
    if (formRef.current?.reportValidity()) onSave()
  }
  function jumpToStep(target: number) {
    if (target === step) return
    if (target < step || formRef.current?.reportValidity()) setStep(target)
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    if (last) save()
    else setStep(step + 1)
  }
  return (
    <Modal title={title} onClose={onClose} className="journey-modal">
      <div className="form-journey">
        <aside className="journey-aside">
          <div className="journey-progress">
            <span>
              Étape {step + 1} / {steps.length}
            </span>
            <div className="progress-line" aria-hidden="true">
              <span style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
            </div>
          </div>
          <ol className="journey-steps" aria-label="Étapes du formulaire">
            {steps.map((label, i) => (
              <li
                key={label}
                aria-current={step === i ? 'step' : undefined}
                className={i < step ? 'visited' : ''}
              >
                <button
                  type="button"
                  className="journey-step-btn"
                  onClick={() => jumpToStep(i)}
                >
                  <span>{i < step ? <Icon name="check" size={13} animate="draw" /> : i + 1}</span>
                  {label}
                </button>
              </li>
            ))}
          </ol>
          <div className="journey-summary">
            <span className="journey-summary-label">Aperçu</span>
            <p>
              {summary || 'Une idée claire, puis quelques repères. Tu pourras les ajuster ensuite.'}
            </p>
          </div>
        </aside>
        <form
          ref={formRef}
          onSubmit={submit}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault()
              save()
            }
          }}
          className="journey-form"
        >
          <div className="journey-step" key={step}>
            <p className="journey-position">
              Étape {step + 1} sur {steps.length}
            </p>
            <h3 ref={headingRef} tabIndex={-1}>
              {heading}
            </h3>
            <p className="journey-hint">{hint}</p>
            <div className="form">{children}</div>
          </div>
          <div className="journey-actions">
            {step > 0 ? (
              <button type="button" className="button secondary" onClick={() => setStep(step - 1)}>
                Retour
              </button>
            ) : (
              <button type="button" className="text-button" onClick={save}>
                {saveLabel}
              </button>
            )}
            <button type="submit" className="button primary">
              {last ? saveLabel : 'Continuer'}
              {!last && <Icon name="arrow" size={16} />}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  )
}
