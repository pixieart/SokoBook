interface FeaturePlaceholderProps {
  title: string
  description: string
}

export function FeaturePlaceholder({
  title,
  description,
}: FeaturePlaceholderProps) {
  return (
    <section>
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="mt-2 text-[#5d6e62]">{description}</p>
    </section>
  )
}
