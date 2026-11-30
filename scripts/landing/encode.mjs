// Converte as gravações (.webm) em vídeos leves para a landing: MP4 em loop + capa WebP.
// Uso: node encode.mjs <pasta-gravacoes> <pasta-saida>   (precisa do ffmpeg no PATH)
import { execFileSync } from "child_process";
import { mkdirSync, readdirSync } from "fs";
import { basename, join } from "path";

const [src, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });

for (const file of readdirSync(src).filter((f) => f.endsWith(".webm"))) {
  const name = basename(file, ".webm");
  const input = join(src, file);
  // Celular em 540 px de largura; telas de computador em 1280 px.
  const scale = name.startsWith("app-") ? "scale=540:-2" : "scale=1280:-2";
  const ff = (...args) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args], { stdio: "inherit" });
  ff("-ss", "0.4", "-i", input, "-vf", `${scale}:flags=lanczos,fps=30`, "-an", "-c:v", "libx264", "-preset", "slow",
    "-crf", "26", "-pix_fmt", "yuv420p", "-movflags", "+faststart", join(out, `${name}.mp4`));
  ff("-ss", "1", "-i", input, "-vf", `${scale}:flags=lanczos`, "-frames:v", "1", "-q:v", "78", join(out, `${name}.webp`));
  console.log("ok", name);
}
