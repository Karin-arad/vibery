-- handle_new_user is only an auth.users trigger; clients must not call it as an RPC.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
