/** Marca do MeuOdonto: dente estilizado num quadrado com a cor do produto. */
export function ToothMark({ size = 36, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="mo-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#14b8a6" />
          <stop offset="1" stopColor="#0f766e" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#mo-grad)" />
      <path
        d="M20 15c-5.5 0-9 4.3-9 10.5 0 8.5 4.3 12.6 6.4 21 1.2 4.6 6.6 4.5 7.6 0l2-8.4c.6-2.3 3.4-2.3 4 0l2 8.4c1 4.5 6.4 4.6 7.6 0 2.1-8.4 6.4-12.5 6.4-21C49 19.3 45.5 15 40 15c-4.2 0-6 2.2-8 2.2S26.2 15 20 15z"
        fill="#fff"
      />
    </svg>
  );
}

export function Logo({ size = 34, dark = false }: { size?: number; dark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <ToothMark size={size} />
      <span className={`text-lg font-extrabold tracking-tight ${dark ? "text-white" : "text-ink"}`}>
        Meu<span className={dark ? "text-teal-200" : "text-primary"}>Odonto</span>
      </span>
    </span>
  );
}
