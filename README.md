# Dentista

SaaS odontológico no mesmo desenho do ERP Globaltec: apenas `backend/` (NestJS + Prisma) e `frontend/` (Vite + React + Tailwind). O app mobile (`apps/` / Expo) foi removido por enquanto.

## Subir

Na raiz do projeto:

```bash
npm install --prefix backend
npm install --prefix frontend
npm run db:setup
npm run dev
```

Isso sobe **API + front** juntos. Antes de subir, aplica as migrações pendentes do Prisma (`migrate deploy`, sem apagar dados) e regenera o Prisma Client se o `schema.prisma` mudou — útil depois de um `git pull`. O script libera as portas `3000` e `5173` antes de iniciar (e de novo no Ctrl+C), evitando o erro de porta ocupada no Windows com o Nest `--watch`.

- Front: http://localhost:5173 (proxy `/api` → :3000)
- API: http://localhost:3000
- Só API: `npm run dev:backend`
- Só front: `npm run dev:frontend`
- Liberar portas manualmente: `npm run free:ports`
- Postgres Docker: porta **5433**

## Logins (senha `senha123`)

- `plataforma@odonto.app` (administração geral: cadastra e gerencia as clínicas-clientes)
- `admin@sorriso.com`
- `dentista@sorriso.com`
- `recepcao@sorriso.com`
- `paciente@email.com`


## Testes

```bash
npm test
```

Recria um banco separado (`<seu banco>_test`, no mesmo Postgres do `.env`) e roda os testes das regras críticas: choque de horário e bloqueios da agenda, permissões por papel, fluxo orçamento → aprovação → tratamento → cobrança e lembretes. O banco de desenvolvimento não é tocado. Para usar outro banco, defina `TEST_DATABASE_URL` (o nome precisa terminar em `_test`).

## Site e assinaturas (MeuOdonto)

- `/` — página de apresentação com planos (quem já está logado vai direto ao sistema).
- `/comecar` — cadastro da clínica com **14 dias de teste grátis**: cria a clínica, o administrador (e o dentista, se marcar), um catálogo inicial de tratamentos e já entra.
- **Assinatura** (menu do administrador) — escolhe o plano (por número de dentistas), mensal ou anual, e paga pelo Asaas. Teste vencido ou pagamento atrasado além de 5 dias pausam o acesso (a API responde 402); os dados ficam guardados.
- Sem `ASAAS_API_KEY`, em desenvolvimento, o pagamento é simulado na própria tela. Veja [DEPLOY.md](DEPLOY.md) para ligar o Asaas.
- A clínica de exemplo do seed é "cortesia" (liberada sem cobrança).

## Rotinas da clínica

- **Financeiro** (administração e recepção): caixa do dia por forma de pagamento, parcelas a receber e vencidas, cobrança à vista ou parcelada ligada ao orçamento aprovado. Na ficha do paciente, aba **Financeiro**.
- **Lembrete de consulta**: um dia antes, o paciente recebe e-mail com link para confirmar ou desmarcar (`/confirmar`). Na agenda, cada consulta tem botões para mandar o lembrete na hora pelo e-mail ou pelo WhatsApp. Liga/desliga em **Aparência**.
- **Arquivos do paciente**: raio-X, fotos, exames (só corpo clínico) e termos assinados, gravados em `UPLOAD_DIR` (padrão `backend/uploads`). Cada arquivo pode ser liberado para o paciente ver no app.
- **Agenda**: visão do dia por dentista (clique num horário vago para marcar), filtro por dentista e bloqueios de horário (almoço, folga, feriado da clínica toda).

## Produção

Veja [DEPLOY.md](DEPLOY.md). Sem SMTP configurado (desenvolvimento), os e-mails de "esqueci a senha" e de convite aparecem no log da API.
