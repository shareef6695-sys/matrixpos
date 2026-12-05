/** The company logo uploaded under Company details, at the top of a printed document. Nothing when there is none. */
export function CompanyLogo({ url, name, className = "mb-3 max-h-16 max-w-[240px]" }: { url: string | null; name: string; className?: string }) {
  if (!url) return null;
  // eslint-disable-next-line @next/next/no-img-element -- a small same-origin image that must print exactly as is
  return <img src={url} alt={name} className={`block object-contain ${className}`} />;
}
