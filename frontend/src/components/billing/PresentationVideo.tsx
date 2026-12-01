import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";

/**
 * Vídeo de apresentação do topo da página inicial.
 *
 * Começa a tocar sozinho ao abrir o site. Os navegadores só deixam um vídeo
 * tocar sozinho se ele estiver sem som, então ele começa mudo, com a legenda
 * queimada, e o botão "Ativar som" volta ao início com a narração.
 * Quem pediu "reduzir movimento" no sistema vê o pôster e dá o play.
 */
export function PresentationVideo({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const [askedSound, setAskedSound] = useState(false);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    video.muted = true;
    void video.play().catch(() => undefined);
  }, []);

  function enableSound() {
    const video = ref.current;
    if (!video) return;
    video.muted = false;
    setMuted(false);
    // Na primeira vez, recomeça para ouvir a apresentação desde o início.
    if (!askedSound) video.currentTime = 0;
    setAskedSound(true);
    void video.play().catch(() => undefined);
  }

  function toggleMute() {
    const video = ref.current;
    if (!video) return;
    if (video.muted) {
      enableSound();
    } else {
      video.muted = true;
      setMuted(true);
    }
  }

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-900 shadow-[0_40px_80px_-30px_rgb(15_23_42/0.45)] ring-1 ring-black/5 ${className}`}
    >
      <video
        ref={ref}
        className="block aspect-video w-full"
        poster="/landing/videos/apresentacao.webp"
        muted
        playsInline
        loop
        preload="auto"
        controls={askedSound}
        aria-label="Vídeo de apresentação do MeuOdonto"
        onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
      >
        <source src="/landing/videos/apresentacao.mp4" type="video/mp4" />
      </video>

      {!askedSound ? (
        <button
          type="button"
          onClick={enableSound}
          className="absolute bottom-4 left-4 inline-flex items-center gap-2 rounded-full bg-slate-900/80 px-4 py-2.5 text-sm font-semibold text-white shadow-lg ring-1 ring-white/20 backdrop-blur transition hover:bg-slate-900 sm:bottom-6 sm:left-6 sm:text-base"
        >
          <Volume2 size={18} />
          Ativar som
        </button>
      ) : (
        <button
          type="button"
          onClick={toggleMute}
          aria-label={muted ? "Ativar som" : "Tirar o som"}
          className="absolute right-4 top-4 rounded-full bg-slate-900/70 p-2.5 text-white ring-1 ring-white/20 backdrop-blur transition hover:bg-slate-900"
        >
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
      )}
    </div>
  );
}
