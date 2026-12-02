create or replace function exec_sql(sql text, params jsonb default '[]'::jsonb)
returns jsonb
language plpgsql
security definer
as $$
declare
  arr jsonb := '[]'::jsonb;
  rec record;
  has_rows boolean := false;
begin
  -- Attempt to run as a row-returning statement.
  begin
    for rec in execute sql loop
      has_rows := true;
      arr := arr || to_jsonb(rec);
    end loop;
    if has_rows then
      return arr;
    end if;
  exception when others then
    -- Not a row-returning statement (or error); fall through.
    null;
  end;
  -- Execute as a non-returning statement.
  begin
    execute sql;
  exception when others then
    raise;
  end;
  return '[]'::jsonb;
end;
$$;
