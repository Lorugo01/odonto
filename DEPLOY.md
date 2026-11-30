# Colocar no ar

Roteiro para publicar o sistema num servidor (VPS) com Docker. Tudo roda em
quatro contêineres: banco, API, front com HTTPS (Caddy) e backup diário.

## 1. O que você precisa

- Um servidor Linux com Docker (ex.: Hetzner, DigitalOcean, Contabo, AWS
  Lightsail; 2 GB de RAM bastam para começar).
- Um domínio com um registro **A** apontando para o IP do servidor
  (ex.: `meuodonto.com`). Aponte também `www` para o mesmo IP, se quiser.
- Uma conta de envio de e-mail por SMTP (Resend, Amazon SES, Brevo…), com o
  domínio verificado. Sem isso, "esqueci a senha" e convites não chegam.
- As portas 80 e 443 liberadas no firewall.

## 2. Configurar

```bash
git clone <seu-repositório> odonto && cd odonto
cp deploy/.env.prod.example deploy/.env.prod
openssl rand -hex 32        # cole o resultado em JWT_SECRET
nano deploy/.env.prod       # domínio, senha do banco, SMTP
```

A API **não sobe** em produção se faltar `JWT_SECRET` forte, `APP_URL`,
`CORS_ORIGINS` ou `SMTP_HOST` — o erro aparece em `docker compose logs api`.

## 3. Subir

```bash
docker compose -f docker-compose.prod.yml --env-file deploy/.env.prod up -d --build
```

Na primeira subida a API aplica todas as migrações. O seed (dados de exemplo)
**não** roda em produção.

## 4. Criar o administrador da plataforma

Não há cadastro aberto para esse papel. Crie a primeira conta pelo banco e use
"Esqueci minha senha" para definir a senha:

```bash
docker compose -f docker-compose.prod.yml --env-file deploy/.env.prod exec db \
  psql -U odonto -d odonto -c "INSERT INTO \"User\" (id, email, name, \"passwordHash\", \"isPlatformAdmin\", \"updatedAt\") VALUES ('platform-admin', 'voce@meuodonto.com', 'Seu Nome', '!', true, now());"
```

Depois, em `https://meuodonto.com/esqueci-senha`, informe esse e-mail. Ao entrar,
você cai na **Administração geral**, onde cadastra cada clínica-cliente e o
primeiro administrador dela (que recebe o convite por e-mail).

## 5. Cobrança das clínicas (Asaas)

O site (`/`) mostra os planos; a clínica se cadastra em `/comecar`, ganha 14 dias
de teste e assina em **Assinatura**. O pagamento (Pix, boleto ou cartão) é feito
na página de fatura do Asaas e a renovação é automática.

1. Crie a conta no [Asaas](https://www.asaas.com) e conclua a aprovação da conta.
2. Em **Integrações → Chave de API**, gere a chave e coloque em `ASAAS_API_KEY`.
   Para testar antes, use uma conta do sandbox e `ASAAS_API_URL=https://api-sandbox.asaas.com/v3`.
3. Gere um token (`openssl rand -hex 24`) e coloque em `ASAAS_WEBHOOK_TOKEN`.
4. Em **Integrações → Webhooks**, crie um webhook:
   - URL: `https://meuodonto.com/api/public/asaas/webhook`
   - Token de autenticação: o mesmo valor de `ASAAS_WEBHOOK_TOKEN`
   - Eventos: cobranças (`PAYMENT_*`) e assinaturas (`SUBSCRIPTION_*`)
5. Suba de novo a API. Faça uma assinatura de teste no sandbox e confira que o
   acesso é liberado depois do pagamento.

Regras: teste grátis de 14 dias; depois do vencimento há 5 dias de tolerância
antes de pausar o acesso. Pausar não apaga nada: pagou, volta na hora. Preços e
limites de dentistas são editados em **Administração geral → Planos**. Clínicas
parceiras podem ser liberadas sem cobrança na ficha da clínica.

Sem `ASAAS_API_KEY`, em desenvolvimento, o pagamento é **simulado** (botão
"Simular pagamento" na tela de assinatura). Em produção, sem a chave, ninguém
consegue assinar.

## 6. Atualizar

```bash
git pull
docker compose -f docker-compose.prod.yml --env-file deploy/.env.prod up -d --build
```

## 7. Backups

- Todo dia às 03h o contêiner `backup` grava `backups/odonto-AAAA-MM-DD.dump`
  (banco) e `backups/arquivos-AAAA-MM-DD.tar.gz` (raio-X, fotos e termos
  enviados), e mantém os últimos 14 dias.
- Os arquivos dos pacientes ficam no volume Docker `uploads`. Restaurar:
  `docker compose ... run --rm -v $(pwd)/backups:/b api tar -xzf /b/arquivos-AAAA-MM-DD.tar.gz -C /app/uploads`.
- **Copie essa pasta para fora do servidor** (bucket S3/Backblaze, rclone…):
  um backup no mesmo disco não protege contra perda do servidor.
- Restaurar: `pg_restore -h localhost -U odonto -d odonto --clean arquivo.dump`.
- Teste uma restauração antes de colocar a primeira clínica.

## 8. Antes do primeiro cliente

- [ ] HTTPS funcionando no domínio
- [ ] Assinatura de teste paga no sandbox do Asaas liberando o acesso (webhook chegando)
- [ ] Termos de uso do MeuOdonto escritos (o cadastro pede o aceite)
- [ ] "Esqueci minha senha" chegando no e-mail (confira o spam)
- [ ] `TZ` no `.env.prod` igual ao fuso da clínica (caixa do dia e vencimentos usam esse fuso)
- [ ] Lembrete de consulta chegando (marque uma consulta para amanhã e espere até 10 min)
- [ ] Backup copiado para fora do servidor e restauração testada
- [ ] Política de privacidade (`/privacidade`) revisada pelo jurídico
- [ ] Contrato com a clínica definindo controlador (clínica) e operador (você)
