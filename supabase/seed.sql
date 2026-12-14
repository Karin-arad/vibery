insert into public.categories (slug, label_en, label_he, sort) values
  ('productivity',    'Productivity',    'פרודוקטיביות', 10),
  ('writing',         'Writing',         'כתיבה',        20),
  ('ai',              'AI',              'בינה מלאכותית', 30),
  ('education',       'Education',       'חינוך',        40),
  ('design',          'Design',          'עיצוב',        50),
  ('games',           'Games',           'משחקים',       60),
  ('health',          'Health',          'בריאות',       70),
  ('developer-tools', 'Developer tools', 'כלים למפתחים', 80),
  ('finance',         'Finance',         'פיננסים',      90),
  ('other',           'Other',           'אחר',          100)
on conflict (slug) do update
  set label_en = excluded.label_en, label_he = excluded.label_he, sort = excluded.sort;
