import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PackingListPhoto as PhotoRecord } from '../../db'
import { repositories } from '../../db'

interface PackingListPhotoProps {
  batchId: number
  photos: PhotoRecord[]
  onError: (message: string) => void
}

export function PackingListPhoto({
  batchId,
  photos,
  onError,
}: PackingListPhotoProps) {
  const { t } = useTranslation()
  const [isSaving, setIsSaving] = useState(false)

  async function handleFile(file: File | undefined) {
    if (!file) {
      return
    }
    if (!file.type.startsWith('image/')) {
      onError(t('packing.imageRequired'))
      return
    }
    setIsSaving(true)
    try {
      await repositories.attachPackingListPhoto(batchId, file.name, file)
      onError('')
    } catch {
      onError(t('packing.photoError'))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <section className="space-y-3" aria-labelledby="paper-photo-heading">
      <div>
        <h2 id="paper-photo-heading" className="text-xl font-bold">
          {t('packing.paperPhoto')}
        </h2>
        <p className="mt-1 text-sm text-[#5d6e62]">{t('packing.photoHelp')}</p>
      </div>
      <label className="flex min-h-12 cursor-pointer items-center justify-center rounded-xl border border-[#087f4b] bg-white px-4 text-center font-semibold text-[#087f4b]">
        {isSaving ? t('packing.savingPhoto') : t('packing.choosePhoto')}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          disabled={isSaving}
          onChange={(event) => {
            void handleFile(event.target.files?.[0])
            event.target.value = ''
          }}
          className="sr-only"
        />
      </label>
      {photos.length > 0 && (
        <ul className="grid grid-cols-2 gap-3">
          {photos.map((photo) => (
            <PhotoThumbnail key={photo.id} photo={photo} />
          ))}
        </ul>
      )}
    </section>
  )
}

function PhotoThumbnail({ photo }: { photo: PhotoRecord }) {
  const { t } = useTranslation()
  const [preview, setPreview] = useState<string | null>(null)

  useEffect(() => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPreview(reader.result)
      }
    }
    reader.readAsDataURL(photo.image)
    return () => reader.abort()
  }, [photo.image])

  return (
    <li className="overflow-hidden rounded-xl bg-white">
      {preview && (
        <img
          src={preview}
          alt={t('packing.photoAlt', { filename: photo.filename })}
          className="aspect-square w-full object-cover"
        />
      )}
      <p className="truncate px-3 py-2 text-sm text-[#5d6e62]">
        {photo.filename}
      </p>
    </li>
  )
}
