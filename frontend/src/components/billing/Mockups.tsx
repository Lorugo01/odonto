import { ReactNode, useEffect, useRef } from "react";

/**
 * Vídeo curto em loop, sem som (funciona como um GIF, mas bem mais leve).
 * Só carrega e toca quando aparece na tela; respeita "reduzir movimento".
 */
export function LoopVideo({ name, label, className = "" }: { name: string; label: string; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          if (video.preload === "none") video.preload = "auto";
          void video.play().catch(() => undefined);
        } else {
          video.pause();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(video);
    return () => io.disconnect();
  }, [name]);
  return (
    <video
      ref={ref}
      key={name}
      className={`block w-full ${className}`}
      poster={`/landing/videos/${name}.webp`}
      muted
      loop
      playsInline
      preload="none"
      aria-label={label}
    >
      <source src={`/landing/videos/${name}.mp4`} type="video/mp4" />
    </video>
  );
}

/** Print do sistema numa janela de navegador estilizada. */
export function BrowserFrame({
  src,
  alt,
  url = "meuodonto.com",
  className = "",
  eager = false,
  video,
}: {
  src?: string;
  alt: string;
  url?: string;
  className?: string;
  eager?: boolean;
  /** Nome do vídeo em /landing/videos (substitui a imagem). */
  video?: string;
}) {
  return (
    <div className={`overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_40px_80px_-30px_rgb(15_23_42/0.35)] ring-1 ring-black/5 ${className}`}>
      <div className="flex items-center gap-2 border-b border-slate-200/80 bg-slate-50 px-4 py-2.5">
        <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
        <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
        <span className="h-3 w-3 rounded-full bg-[#28c840]" />
        <span className="mx-auto hidden rounded-md bg-white px-12 py-1 text-[11px] font-medium text-slate-400 ring-1 ring-slate-200 sm:block">
          {url}
        </span>
      </div>
      {video ? (
        <LoopVideo name={video} label={alt} className="aspect-[16/10] bg-slate-50" />
      ) : (
        <img src={src} alt={alt} loading={eager ? "eager" : "lazy"} className="block w-full" width={2160} height={1350} />
      )}
    </div>
  );
}

/** Vídeo do app do paciente num celular. */
export function PhoneVideo({ name, label, className = "" }: { name: string; label: string; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-[2.2rem] border-[7px] border-slate-900 bg-slate-900 shadow-[0_30px_60px_-20px_rgb(15_23_42/0.5)] ${className}`}>
      <LoopVideo name={name} label={label} className="aspect-[390/844] rounded-[1.7rem] bg-slate-50 object-cover" />
    </div>
  );
}

/** Print do app do paciente num celular. */
export function PhoneFrame({ src, alt, className = "" }: { src: string; alt: string; className?: string }) {
  return (
    <div
      className={`overflow-hidden rounded-[2.2rem] border-[7px] border-slate-900 bg-slate-900 shadow-[0_30px_60px_-20px_rgb(15_23_42/0.5)] ${className}`}
    >
      <img src={src} alt={alt} loading="lazy" className="block w-full rounded-[1.7rem]" width={1170} height={2532} />
    </div>
  );
}

/** Etiqueta flutuante sobre os prints (ex.: "Pagamento recebido"). */
export function FloatingChip({ icon, title, text, className = "" }: { icon: ReactNode; title: string; text: string; className?: string }) {
  return (
    <div className={`flex items-center gap-3 rounded-2xl border border-white/60 bg-white/95 px-4 py-3 shadow-[0_20px_40px_-16px_rgb(15_23_42/0.35)] backdrop-blur ${className}`}>
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">{icon}</span>
      <span>
        <span className="block text-sm font-bold text-ink">{title}</span>
        <span className="block text-xs text-ink-muted">{text}</span>
      </span>
    </div>
  );
}
