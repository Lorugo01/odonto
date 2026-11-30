# Prints e vídeos da landing

Gerados a partir do sistema rodando localmente, com a clínica de demonstração
do seed (Clínica Sorriso). Use quando o visual mudar ou para o vídeo de
apresentação.

Pré-requisitos: `npm run dev` na raiz, Google Chrome instalado (ou
`CHROME_PATH` apontando para o Chrome/Edge) e `ffmpeg` no PATH (só para os vídeos).

```bash
cd scripts/landing
npm install
npm run prints   # frontend/public/landing/*.webp
npm run videos   # frontend/public/landing/videos/*.mp4 + capa .webp
```

Os vídeos gravam fluxos reais (o cursor é desenhado na página):

| Arquivo | Fluxo |
| --- | --- |
| `agenda` | Recepção abre o dia por dentista e encaixa um paciente num horário vago |
| `financeiro` | Cobrança parcelada lançada na ficha do paciente e o caixa do dia |
| `cadastro` | Nova clínica cria a conta de teste grátis e vê os planos |
| `app-paciente` | Paciente pede consulta pelo celular |

Atenção: as gravações criam dados de verdade no banco local (consultas,
cobranças, uma clínica nova por execução). Para gravar um fluxo só:
`node record.mjs gravacoes agenda` e depois `node encode.mjs gravacoes ../../frontend/public/landing/videos`.
