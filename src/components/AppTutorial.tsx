import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { saveTutorialCompletion } from './tutorialStorage'

export function AppTutorial({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const [step, setStep] = useState(0)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const nextButtonRef = useRef<HTMLButtonElement>(null)
  const stepCount = 4

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    dialog.showModal()
    nextButtonRef.current?.focus()
    return () => dialog.close()
  }, [])

  function finish() {
    saveTutorialCompletion()
    onClose()
  }

  const stepTitle = t(`more.tutorialSteps.${step}.title`)
  const stepHelp = t(`more.tutorialSteps.${step}.help`)
  const stepLocation = t(`more.tutorialSteps.${step}.location`)

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="tutorial-title"
      aria-describedby="tutorial-help"
      onCancel={(event) => {
        event.preventDefault()
      }}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/50"
    >
      <div className="space-y-5 p-5 sm:p-6">
        <div className="space-y-2">
          <p className="text-sm font-semibold text-brand-500">
            {t('more.tutorialStep', { current: step + 1, total: stepCount })}
          </p>
          <h2 id="tutorial-title" className="text-xl font-bold">
            {stepTitle}
          </h2>
          <p id="tutorial-help" className="text-muted">
            {stepHelp}
          </p>
        </div>
        <div className="rounded-xl border-2 border-brand-200 bg-brand-50 p-4">
          <p className="mb-1 text-sm font-bold text-brand-700">
            {t('more.tutorialWhere')}
          </p>
          <p className="text-sm font-medium text-ink">{stepLocation}</p>
        </div>
        <p className="text-sm text-muted">{t('more.tutorialStay')}</p>
        <div className="flex gap-2" aria-hidden="true">
          {Array.from({ length: stepCount }, (_, index) => (
            <span
              key={index}
              className={`h-1.5 flex-1 rounded-full ${
                index <= step ? 'bg-brand-500' : 'bg-line'
              }`}
            />
          ))}
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <button
            type="button"
            onClick={finish}
            className="min-h-12 rounded-xl px-4 font-semibold text-muted hover:bg-canvas"
          >
            {t('more.tutorialSkip')}
          </button>
          <div className="flex gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep((current) => current - 1)}
                className="min-h-12 flex-1 rounded-xl border border-line-strong px-4 font-semibold sm:flex-none"
              >
                {t('more.tutorialBack')}
              </button>
            )}
            {step < stepCount - 1 ? (
              <button
                ref={nextButtonRef}
                type="button"
                onClick={() => setStep((current) => current + 1)}
                className="min-h-12 flex-1 rounded-xl bg-brand-500 px-5 font-semibold text-white sm:flex-none"
              >
                {t('more.tutorialNext')}
              </button>
            ) : (
              <button
                ref={nextButtonRef}
                type="button"
                onClick={finish}
                className="min-h-12 flex-1 rounded-xl bg-brand-500 px-5 font-semibold text-white sm:flex-none"
              >
                {t('more.tutorialDone')}
              </button>
            )}
          </div>
        </div>
      </div>
    </dialog>
  )
}
