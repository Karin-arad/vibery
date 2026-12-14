-- Catalog search/browse. SECURITY DEFINER so it can read app_stats (not readable by
-- clients); it therefore filters status = 'published' itself and returns only card fields.

create function public.search_apps(
  p_q text default null,
  p_category text default null,
  p_price text default null,
  p_lang text default null,
  p_sort text default null,
  p_page int default 1
) returns table (
  slug text,
  name text,
  tagline text,
  icon_path text,
  category text,
  price_type text,
  price_text text,
  content_lang text,
  opens_total bigint,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_page_size constant int := 24;
  v_q text := nullif(btrim(coalesce(p_q, '')), '');
  v_tsq tsquery;
  v_like text;
  v_relevance boolean;
begin
  if p_page is null or p_page < 1 then
    raise exception 'invalid page' using errcode = '22023';
  end if;
  if p_sort is not null and p_sort not in ('popular', 'new', 'top') then
    raise exception 'invalid sort' using errcode = '22023';
  end if;

  if v_q is not null then
    v_tsq := websearch_to_tsquery('simple', v_q);
    v_like := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  -- Relevance only when searching and no explicit sort; 'top' falls back to 'new' until Phase 2.
  v_relevance := v_q is not null and p_sort is null;

  return query
  select
    a.slug, a.name, a.tagline, a.icon_path, a.category, a.price_type, a.price_text,
    a.content_lang,
    coalesce(s.opens_total, 0)::bigint,
    count(*) over ()
  from public.apps a
  left join public.app_stats s on s.app_id = a.id
  where a.status = 'published'
    and (p_category is null or a.category = p_category)
    and (p_price is null or a.price_type = p_price)
    and (p_lang is null or a.content_lang = p_lang)
    and (
      v_q is null
      or a.search @@ v_tsq
      or a.name operator(extensions.%) v_q
      or a.name ilike v_like
      or exists (
        select 1 from public.app_translations t
        where t.app_id = a.id
          and to_tsvector('simple', t.name || ' ' || t.tagline || ' ' || t.description) @@ v_tsq
      )
    )
  order by
    case when v_relevance then ts_rank(a.search, v_tsq) end desc nulls last,
    case when p_sort = 'popular' then s.visitors_30d end desc nulls last,
    a.created_at desc,
    a.id
  limit c_page_size
  offset (p_page - 1) * c_page_size;
end;
$$;

revoke all on function public.search_apps(text, text, text, text, text, int) from public;
grant execute on function public.search_apps(text, text, text, text, text, int) to anon, authenticated;
