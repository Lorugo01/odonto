# Colocar no ar

Roteiro para publicar o sistema num servidor (VPS) com Docker. Tudo roda em
quatro contêineres: banco, API, front com HTTPS (Caddy) e backup diário.

## 1. O que você precisa

- Um servidor Linux com Docker (ex.: Hetzner, DigitalOcean, Contabo, AWS
  Lightsail; 2 GB de RAM bastam para começar).
- Um domínio com um registro **A** apontando para o IP do servidor
  (ex.: `app.suaempresa.com.br`).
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
  psql -U odonto -d odonto -c "INSERT INTO \"User\" (id, email, name, \"passwordHash\", \"isPlatformAdmin\", \"updatedAt\") VALUES ('platform-admin', 'voce@suaempresa.com.br', 'Seu Nome', '!', true, now());"
```

Depois, em `https://SEU-DOMINIO/esqueci-senha`, informe esse e-mail. Ao entrar,
você cai na **Administração geral**, onde cadastra cada clínica-cliente e o
primeiro administrador dela (que recebe o convite por e-mail).

## 5. Atualizar

```bash
git pull
docker compose -f docker-compose.prod.yml --env-file deploy/.env.prod up -d --build
```

## 6. Backups

- Todo dia às 03h o contêiner `backup` grava `backups/odonto-AAAA-MM-DD.dump`
  e mantém os últimos 14 dias.
- **Copie essa pasta para fora do servidor** (bucket S3/Backblaze, rclone…):
  um backup no mesmo disco não protege contra perda do servidor.
- Restaurar: `pg_restore -h localhost -U odonto -d odonto --clean arquivo.dump`.
- Teste uma restauração antes de colocar a primeira clínica.

## 7. Antes do primeiro cliente

- [ ] HTTPS funcionando no domínio
- [ ] "Esqueci minha senha" chegando no e-mail (confira o spam)
- [ ] Backup copiado para fora do servidor e restauração testada
- [ ] Política de privacidade (`/privacidade`) revisada pelo jurídico
- [ ] Contrato com a clínica definindo controlador (clínica) e operador (você)
