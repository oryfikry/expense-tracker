export function ProgressBar({ value, className = '', barClassName = 'bg-lime' }) {
  return <div className={`h-2 overflow-hidden rounded-full bg-neutral-100 ${className}`}><div className={`h-full rounded-full transition-all ${barClassName}`} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} /></div>
}
