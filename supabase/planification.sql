-- À exécuter une fois sur le projet en ligne, avec son adresse. Relançable. Pas une migration : une base locale ne doit pas appeler le vrai site.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select cron.schedule('catalogue', '*/5 * * * *',
  $$ select net.http_post(url := 'https://bjfnvtikjaxcnntfbjfc.supabase.co/functions/v1/catalogue', body := '{}'::jsonb, timeout_milliseconds := 60000) $$);
-- pg_cron garde l'historique pour toujours : on l'élague chaque semaine.
select cron.schedule('catalogue-menage', '17 9 * * 0', $$ delete from cron.job_run_details where end_time < now() - interval '14 days' $$);
-- Notifications sur les appareils. La base ne donne rien à envoyer la nuit.
select cron.schedule('notifications', '23 * * * *',
  $$ select net.http_post(url := 'https://bjfnvtikjaxcnntfbjfc.supabase.co/functions/v1/notifications', body := '{}'::jsonb, timeout_milliseconds := 60000) $$);
-- Dates et prix de deux librairies du Québec, le lundi de 5 h à 17 h environ, deux ISBN à la fois.
select cron.schedule('librairies', '*/5 10-21 * * 1',
  $$ select net.http_post(url := 'https://bjfnvtikjaxcnntfbjfc.supabase.co/functions/v1/librairies', body := '{}'::jsonb, timeout_milliseconds := 60000) $$);
-- Popularité des séries, du 2 au 4 du mois : Wikimedia a alors compté tout le mois d'avant.
select cron.schedule('popularite', '*/5 * 2-4 * *',
  $$ select net.http_post(url := 'https://bjfnvtikjaxcnntfbjfc.supabase.co/functions/v1/popularite', body := '{}'::jsonb, timeout_milliseconds := 60000) $$);
