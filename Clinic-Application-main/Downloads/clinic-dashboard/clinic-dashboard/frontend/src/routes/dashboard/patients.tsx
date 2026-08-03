import { createFileRoute } from '@tanstack/react-router'
import clsx from 'clsx'
import { CheckCircle2, FileText, Loader2, UploadCloud } from 'lucide-react'
import { useState } from 'react'
import { Avatar, Card, CardHeader } from '#/components/ui/Card'
import { PageHeader } from '#/components/ui/PageHeader'
import { StatusBadge } from '#/components/ui/StatusBadge'
import { patients as initialPatients } from '#/data/mock'
import type { MedicalHistoryEntry, Patient } from '#/data/types'
import { formatRelative } from '#/lib/format'

export const Route = createFileRoute('/dashboard/patients')({
  component: PatientsPage,
})

type UploadState = 'idle' | 'uploading' | 'extracted'

const EXTRACTED_RESULT = {
  diagnosis: 'Mild inflammatory acne (face)',
  doctor: 'Dr. Anjali Menon',
  medications: [
    'Adapalene 0.1% gel - apply nightly',
    'Doxycycline 100mg - once daily, 6 weeks',
    'Benzoyl peroxide 2.5% wash - morning',
  ],
}

function PatientsPage() {
  const [patients, setPatients] = useState<Array<Patient>>(initialPatients)
  const [selectedId, setSelectedId] = useState(initialPatients[0]?.id ?? '')
  const [uploadState, setUploadState] = useState<UploadState>('idle')

  const selected = patients.find((p) => p.id === selectedId) ?? patients[0]

  function selectPatient(id: string) {
    setSelectedId(id)
    setUploadState('idle')
  }

  function processPrescription() {
    if (uploadState === 'uploading') return
    setUploadState('uploading')
    setTimeout(() => {
      const entry: MedicalHistoryEntry = {
        id: `mh-${Date.now()}`,
        date: new Date().toISOString(),
        doctor: EXTRACTED_RESULT.doctor,
        diagnosis: EXTRACTED_RESULT.diagnosis,
        source: 'AI extracted',
        medications: EXTRACTED_RESULT.medications,
      }
      setPatients((prev) =>
        prev.map((p) =>
          p.id === selected.id ? { ...p, history: [entry, ...p.history] } : p,
        ),
      )
      setUploadState('extracted')
    }, 1800)
  }

  return (
    <div>
      <PageHeader
        title="Patient Records"
        description="Upload a prescription photo — the assistant reads it and adds it to the patient's medical history."
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[280px_1fr]">
        <Card padded={false} className="p-3">
          <div className="px-2 pb-3 pt-1 text-[11px] font-bold uppercase tracking-wide text-ink-300">
            Patients
          </div>
          <div className="flex flex-col gap-1.5">
            {patients.map((patient) => {
              const isSelected = patient.id === selected.id
              return (
                <button
                  key={patient.id}
                  type="button"
                  onClick={() => selectPatient(patient.id)}
                  className={clsx(
                    'flex items-center gap-3 rounded-xl border p-2.5 text-left transition-colors',
                    isSelected ? 'border-brand-200 bg-brand-50/60' : 'border-transparent hover:bg-line-100',
                  )}
                >
                  <Avatar initials={patient.initials} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-semibold text-ink-900">
                      {patient.name}
                    </div>
                    <div className="truncate text-[11px] text-ink-400">
                      {patient.age} · {patient.phone}
                    </div>
                  </div>
                  <span
                    className={clsx(
                      'shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-white',
                      patient.tag === 'Hair' ? 'bg-brand-500' : 'bg-success-500',
                    )}
                  >
                    {patient.tag}
                  </span>
                </button>
              )
            })}
          </div>
        </Card>

        <div className="flex flex-col gap-5">
          <Card>
            <div className="mb-4 flex items-center gap-3.5">
              <Avatar initials={selected.initials} size={48} />
              <div className="flex-1">
                <div className="text-[17px] font-semibold text-ink-900">{selected.name}</div>
                <div className="text-xs text-ink-400">
                  {selected.age} · {selected.phone}
                </div>
              </div>
              <span
                className={clsx(
                  'shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold text-white',
                  selected.tag === 'Hair' ? 'bg-brand-500' : 'bg-success-500',
                )}
              >
                {selected.tag}
              </span>
            </div>

            <button
              type="button"
              onClick={processPrescription}
              disabled={uploadState === 'uploading'}
              className="flex w-full flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-line-200 bg-line-100/30 p-6 text-center transition-colors hover:border-brand-200 hover:bg-brand-50/40 disabled:cursor-wait"
            >
              {uploadState === 'idle' ? (
                <>
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50">
                    <UploadCloud size={22} className="text-brand-500" />
                  </div>
                  <div>
                    <div className="text-[14px] font-semibold text-ink-900">
                      Upload prescription photo
                    </div>
                    <div className="mt-0.5 text-xs text-ink-400">
                      JPG, PNG or PDF — diagnosis &amp; medications extracted automatically
                    </div>
                  </div>
                </>
              ) : null}

              {uploadState === 'uploading' ? (
                <div className="flex flex-col items-center gap-3 py-1">
                  <Loader2 size={32} className="animate-spin text-brand-500" />
                  <div className="text-[13.5px] font-semibold text-brand-600">
                    Reading prescription…
                  </div>
                  <div className="text-xs text-ink-400">
                    Extracting doctor, diagnosis and medication
                  </div>
                </div>
              ) : null}

              {uploadState === 'extracted' ? (
                <div className="w-full text-left">
                  <div className="mb-3 flex items-center justify-center gap-2">
                    <CheckCircle2 size={18} className="text-success-500" />
                    <span className="text-[13.5px] font-semibold text-success-500">
                      Extracted &amp; saved to history
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 rounded-xl border border-line-100 bg-white p-3.5">
                    <div>
                      <div className="text-[10.5px] font-bold uppercase tracking-wide text-ink-300">
                        Doctor
                      </div>
                      <div className="mt-0.5 text-[13px] font-semibold text-ink-900">
                        {EXTRACTED_RESULT.doctor}
                      </div>
                    </div>
                    <div className="col-span-2">
                      <div className="text-[10.5px] font-bold uppercase tracking-wide text-ink-300">
                        Diagnosis
                      </div>
                      <div className="mt-0.5 text-[13px] font-semibold text-ink-900">
                        {EXTRACTED_RESULT.diagnosis}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </button>
          </Card>

          <Card>
            <CardHeader title="Medical history" />
            <div className="relative flex flex-col gap-5 pl-6">
              <div className="absolute bottom-1.5 left-[5px] top-1.5 w-px bg-line-200" />
              {selected.history.map((entry) => (
                <div key={entry.id} className="relative">
                  <span className="absolute -left-6 top-1 h-3 w-3 rounded-full border-[3px] border-brand-500 bg-white" />
                  <div className="mb-1.5 flex flex-wrap items-center gap-2.5">
                    <span className="text-[13.5px] font-semibold text-ink-900">
                      {entry.diagnosis}
                    </span>
                    <span className="text-[11px] text-ink-300">
                      {formatRelative(entry.date)} · {entry.doctor}
                    </span>
                    <StatusBadge status={entry.source} />
                  </div>
                  <div className="flex flex-col gap-1">
                    {entry.medications.map((med) => (
                      <div key={med} className="flex items-center gap-2 text-[12.5px] text-ink-700">
                        <FileText size={12} className="shrink-0 text-ink-300" />
                        {med}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
