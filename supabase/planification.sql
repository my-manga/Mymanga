-- À exécuter une fois sur le projet en ligne, avec son adresse. Relançable. Pas une migration : une base locale ne doit pas appeler le vrai site.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select cron.schedule('catalogue', '*/20 * * * *',
  $$ select net.http_post(url := 'https://bjfnvtikjaxcnntfbjfc.supabase.co/functions/v1/catalogue', body := '{}'::jsonb, timeout_milliseconds := 60000) $$);
-- pg_cron garde l'historique pour toujours : on l'élague chaque semaine.
select cron.schedule('catalogue-menage', '17 9 * * 0', $$ delete from cron.job_run_details where end_time < now() - interval '14 days' $$);
