export function createFeedbackUrl(
  phoneNumber: string | undefined,
  message: string,
): string {
  const number = phoneNumber?.replace(/\D/g, '') ?? ''
  const recipientPath = number ? `/${number}` : '/'
  return `https://wa.me${recipientPath}?text=${encodeURIComponent(message)}`
}
