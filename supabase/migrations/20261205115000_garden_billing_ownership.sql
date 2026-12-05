create table public.garden_billing_subscriptions(
  subscription_id text primary key, customer_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  active_until timestamptz, observed_at timestamptz not null
);
create index garden_billing_user on public.garden_billing_subscriptions(user_id);
create table public.garden_billing_projection(
  user_id uuid primary key references auth.users(id) on delete cascade,
  prior_status text, prior_until timestamptz, written_until timestamptz not null
);
alter table public.garden_billing_subscriptions enable row level security;
alter table public.garden_billing_projection enable row level security;
revoke all on public.garden_billing_subscriptions,public.garden_billing_projection from public,anon,authenticated;
grant all on public.garden_billing_subscriptions,public.garden_billing_projection to service_role;

-- Previous checkouts could lack user metadata. Resolve only the authoritative confirmed auth address.
create function public.resolve_garden_billing_email(p_email text) returns uuid
language sql stable security definer set search_path='' as $$
  select u.id from auth.users u where lower(u.email)=lower(p_email) and u.email_confirmed_at is not null
$$;

create function public.apply_garden_subscription(p_user uuid,p_customer text,p_subscription text,p_until timestamptz,p_observed timestamptz)
returns void language plpgsql security invoker set search_path='' as $$
declare
  profile public.profiles%rowtype;
  previous public.garden_billing_subscriptions%rowtype;
  projected public.garden_billing_projection%rowtype;
  current_until timestamptz;
begin
  select * into strict profile from public.profiles where user_id=p_user for update;
  select * into previous from public.garden_billing_subscriptions where subscription_id=p_subscription for update;
  if found then
    if previous.user_id<>p_user or previous.customer_id<>p_customer then raise exception 'Billing ownership mismatch'; end if;
    if previous.observed_at>=p_observed then return; end if;
    update public.garden_billing_subscriptions set active_until=p_until,observed_at=p_observed where subscription_id=p_subscription;
  else
    insert into public.garden_billing_subscriptions values(p_subscription,p_customer,p_user,p_until,p_observed);
  end if;
  select max(active_until) into current_until from public.garden_billing_subscriptions where user_id=p_user and active_until>now();
  select * into projected from public.garden_billing_projection where user_id=p_user;
  if found then
    if profile.subscription_status='premium' and profile.premium_expires_at is not distinct from projected.written_until then
      profile.subscription_status := projected.prior_status;
      profile.premium_expires_at := projected.prior_until;
    end if;
    delete from public.garden_billing_projection where user_id=p_user;
  end if;
  if current_until is not null and (profile.subscription_status is distinct from 'premium' or
      (profile.premium_expires_at is not null and profile.premium_expires_at<current_until)) then
    insert into public.garden_billing_projection values (p_user,profile.subscription_status,profile.premium_expires_at,current_until);
    update public.profiles set subscription_status='premium',premium_expires_at=current_until where user_id=p_user;
  elsif projected.user_id is not null then
    update public.profiles set subscription_status=profile.subscription_status,premium_expires_at=profile.premium_expires_at where user_id=p_user;
  end if;
end $$;
revoke all on function public.resolve_garden_billing_email(text),public.apply_garden_subscription(uuid,text,text,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.resolve_garden_billing_email(text),public.apply_garden_subscription(uuid,text,text,timestamptz,timestamptz) to service_role;
