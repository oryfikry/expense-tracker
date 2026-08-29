export function Button({ children, variant = 'primary', className = '', ...props }) {
  const variants = {
    primary: 'bg-lime text-ink hover:bg-limeDark',
    dark: 'bg-ink text-white hover:bg-neutral-800',
    secondary: 'border border-line bg-white text-ink hover:bg-panel',
    ghost: 'text-ink hover:bg-panel',
  }
  return <button className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl px-4 text-sm font-bold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 ${variants[variant]} ${className}`} {...props}>{children}</button>
}
