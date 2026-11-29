/**
 * Sobe backend (:3000) + frontend (:5173) a partir da raiz.
 * Libera as portas, sincroniza o Prisma (migrações + client) e mata os
 * filhos no Ctrl+C (Windows incluso).
 */
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const root = path.resolve(__dirname, "..");
const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";

function freePorts() {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(__dirname, "free-port.js"), "3000", "5173"], {
      cwd: root,
      stdio: "inherit",
    });
    child.on("exit", () => resolve());
  });
}

const backendDir = path.join(root, "backend");
const prismaBin = path.join(backendDir, "node_modules", ".bin", isWin ? "prisma.cmd" : "prisma");
const schemaPath = path.join(backendDir, "prisma", "schema.prisma");
/** Hash do schema usado no último `prisma generate` feito por este script. */
const schemaHashFile = path.join(backendDir, "node_modules", ".prisma", "dev-schema.hash");

function runPrisma(args) {
  return new Promise((resolve) => {
    const child = spawn(`"${prismaBin}"`, args, {
      cwd: backendDir,
      stdio: "inherit",
      shell: true,
    });
    child.on("exit", (code) => resolve(code ?? 1));
    child.on("error", () => resolve(1));
  });
}

/**
 * Antes de subir: aplica migrações pendentes (ex.: vindas de um git pull) e
 * regenera o Prisma Client quando o schema mudou. `migrate deploy` só aplica
 * o que falta e nunca apaga dados.
 */
async function syncPrisma() {
  if (!fs.existsSync(prismaBin)) {
    console.error("[dev] Prisma não encontrado. Rode: npm install --prefix backend");
    process.exit(1);
  }

  console.log("[dev] Prisma: aplicando migrações pendentes...");
  if ((await runPrisma(["migrate", "deploy"])) !== 0) {
    console.error(
      "[dev] Falha ao aplicar as migrações. Verifique se o Postgres está no ar e o DATABASE_URL em backend/.env.",
    );
    process.exit(1);
  }

  const hash = crypto.createHash("sha256").update(fs.readFileSync(schemaPath)).digest("hex");
  const previous = fs.existsSync(schemaHashFile) ? fs.readFileSync(schemaHashFile, "utf8").trim() : "";
  if (hash === previous) {
    console.log("[dev] Prisma: client já está atualizado.");
    return;
  }
  console.log("[dev] Prisma: schema mudou, gerando o client...");
  if ((await runPrisma(["generate"])) !== 0) {
    console.error("[dev] Falha no prisma generate.");
    process.exit(1);
  }
  fs.mkdirSync(path.dirname(schemaHashFile), { recursive: true });
  fs.writeFileSync(schemaHashFile, hash);
}

/** @type {import('child_process').ChildProcess[]} */
const children = [];
let shuttingDown = false;

function start(name, args, color) {
  const child = spawn(npmCmd, args, {
    cwd: root,
    stdio: ["inherit", "pipe", "pipe"],
    env: { ...process.env, FORCE_COLOR: "1" },
    shell: isWin,
  });
  children.push(child);

  const prefix = (stream) => {
    stream.on("data", (buf) => {
      const text = buf.toString();
      for (const line of text.split(/\r?\n/)) {
        if (!line) continue;
        process.stdout.write(`${color}[${name}]\x1b[0m ${line}\n`);
      }
    });
  };
  if (child.stdout) prefix(child.stdout);
  if (child.stderr) prefix(child.stderr);

  child.on("exit", (code, signal) => {
    if (shuttingDown) return;
    console.log(`[dev] ${name} encerrou (code=${code}, signal=${signal ?? "-"})`);
    void shutdown(code ?? 1);
  });

  return child;
}

async function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log("\n[dev] Encerrando backend e frontend...");

  for (const child of children) {
    if (!child.pid || child.killed) continue;
    try {
      if (isWin) {
        spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
          stdio: "ignore",
          shell: true,
        });
      } else {
        child.kill("SIGTERM");
      }
    } catch {
      // ignore
    }
  }

  // Garante que a porta não fique órfã após nest --watch
  await new Promise((r) => setTimeout(r, 400));
  await freePorts();
  process.exit(code);
}

process.on("SIGINT", () => void shutdown(0));
process.on("SIGTERM", () => void shutdown(0));

(async () => {
  await freePorts();
  // Com a API parada (portas livres) o engine do Prisma não fica travado no Windows.
  await syncPrisma();
  console.log("[dev] Backend → http://localhost:3000");
  console.log("[dev] Frontend → http://localhost:5173");
  start("api", ["run", "start:dev", "--prefix", "backend"], "\x1b[36m");
  start("web", ["run", "dev", "--prefix", "frontend"], "\x1b[35m");
})();
