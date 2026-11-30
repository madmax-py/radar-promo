-- Dispara o coletor do GitHub Actions a cada 15 minutos a partir do Supabase (pg_cron + pg_net).
--
-- Por quê: o "schedule" do GitHub Actions não é garantido (atrasa, e às vezes não dispara por horas).
-- Aqui o próprio banco chama a API do GitHub, o mesmo que clicar em "Run workflow".
--
-- Como usar (uma vez só, no SQL Editor do Supabase):
--   1. Gere um token fine-grained no GitHub só para o repositório madmax-py/radar-promo,
--      com a permissão "Actions: Read and write" (pode ser o mesmo do GITHUB_TOKEN do Vercel).
--   2. Troque COLE_O_TOKEN_AQUI abaixo pelo token e rode o arquivo inteiro.
--   3. Confira em Integrations → Cron (ou: SELECT * FROM cron.job_run_details ORDER BY start_time DESC LIMIT 5;)
--      e na aba Actions do GitHub, onde as execuções aparecem como "workflow_dispatch".
--
-- Para trocar o token depois:  SELECT vault.update_secret(id, 'novo_token') FROM vault.secrets WHERE name = 'github_token_coletor';
-- Para desligar:               SELECT cron.unschedule('disparar-coletor');

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- o token fica no Vault (criptografado), não no texto do job
SELECT vault.create_secret('COLE_O_TOKEN_AQUI', 'github_token_coletor', 'Token do GitHub para disparar o coletor')
WHERE NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'github_token_coletor');

-- 'cron.schedule' com o mesmo nome substitui o job, então dá para rodar de novo sem duplicar
SELECT cron.schedule(
  'disparar-coletor',
  '*/15 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://api.github.com/repos/madmax-py/radar-promo/actions/workflows/coletor.yml/dispatches',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'github_token_coletor'),
      'Accept', 'application/vnd.github+json',
      'User-Agent', 'radar-promo',
      'Content-Type', 'application/json'
    ),
    body := '{"ref":"main"}'::jsonb
  );
  $$
);
