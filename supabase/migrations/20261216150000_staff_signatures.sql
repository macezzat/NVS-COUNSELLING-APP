-- Step 8C, part 1: staff signatures and acknowledgements (decided by the Principal, 16 Dec 2026).
-- 1. Every staff member adds their own signature and accepts the school's texts before working in the app.
-- 2. The database signs every change a person makes: the audit entry names the signature used. Changes the
--    app makes by itself, or that only follow from a person's change, are recorded without a signature.
-- 3. Each audit entry has a fingerprint; a nightly job seals the new entries together with the seal before.
-- The picture is never readable from a table: only its owner, and a person who may read a signed record,
-- get it from a function. RLS on, closed to anon.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.staff_signatures (
  id       uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff (id),
  added_at timestamptz not null default clock_timestamp(),
  method   text not null check (method in ('drawn', 'photo')),
  -- PNG up to 200 KB. The newest row of a person is the current signature; older ones stay for older records.
  image    bytea not null check (octet_length(image) between 60 and 204800 and substring(image from 1 for 8) = '\x89504e470d0a1a0a'::bytea),
  sha256   text not null
);
create index staff_signatures_staff_idx on public.staff_signatures (staff_id, added_at desc);

create table public.acknowledgement_texts (
  code        text not null check (code ~ '^[A-Z]+$'),
  version     smallint not null check (version > 0),
  position    smallint not null,
  -- Accepted by everyone before working in the app; the others are used where they apply (receipt of a letter).
  required    boolean not null,
  title_en    text not null,
  title_ar    text not null,
  body_en     text not null,
  body_ar     text not null,
  -- Empty: a draft, not yet approved by the school.
  approved_on date,
  primary key (code, version)
);

create table public.acknowledgements (
  id               uuid primary key default gen_random_uuid(),
  staff_id         uuid not null references public.staff (id),
  code             text not null,
  version          smallint not null,
  academic_year_id uuid references public.academic_years (id),
  -- The letter received, for an acknowledgement of receipt.
  ref_entity       text,
  ref_id           uuid,
  language         text not null check (language in ('en', 'ar')),
  accepted_at      timestamptz not null default now(),
  foreign key (code, version) references public.acknowledgement_texts (code, version),
  check ((ref_entity is null) = (ref_id is null))
);
create unique index acknowledgements_once_idx on public.acknowledgements (staff_id, code, version, academic_year_id, ref_id) nulls not distinct;
create index acknowledgements_year_idx on public.acknowledgements (academic_year_id);
create index acknowledgements_text_idx on public.acknowledgements (code, version);
create index acknowledgements_ref_idx on public.acknowledgements (ref_entity, ref_id) where ref_id is not null;

create table public.audit_seals (
  id            bigint generated always as identity primary key,
  sealed_at     timestamptz not null default now(),
  first_id      bigint not null,
  last_id       bigint not null unique,
  entries       int not null,
  hash          text not null,
  previous_hash text not null
);

alter table public.audit_log add column signature_id uuid references public.staff_signatures (id), add column row_hash text;
create index audit_log_signature_idx on public.audit_log (signature_id) where signature_id is not null;

alter table public.staff_signatures      enable row level security;
alter table public.acknowledgement_texts enable row level security;
alter table public.acknowledgements      enable row level security;
alter table public.audit_seals           enable row level security;
revoke all on public.staff_signatures, public.acknowledgement_texts, public.acknowledgements, public.audit_seals from anon, authenticated;
grant select on public.acknowledgement_texts, public.acknowledgements, public.audit_seals to authenticated;

create policy "nobody reads signatures from the table" on public.staff_signatures for select to authenticated using (false);
create policy "active staff read the texts" on public.acknowledgement_texts
  for select to authenticated using ((select app.is_active_staff()));
create policy "own, and those responsible, read acknowledgements" on public.acknowledgements
  for select to authenticated using (
    staff_id = (select app.current_staff_id())
    or (select app.can('warnings.hr')) or (select app.can('staff.manage'))
    or (ref_entity = 'duty_warnings' and app.warning_visible(ref_id))
  );
create policy "audit readers and HR read the seals" on public.audit_seals
  for select to authenticated using ((select app.can('audit.read')) or (select app.can('warnings.hr')));

-- ---------------------------------------------------------------------------
-- The texts. Drafts until the school's lawyer has checked them and the Principal approves them.
-- A changed text is a new version; a version somebody accepted is never changed.
-- ---------------------------------------------------------------------------
insert into public.acknowledgement_texts (code, version, position, required, title_en, title_ar, body_en, body_ar) values
('ESIGN', 1, 1, true, 'Electronic signature', 'التوقيع الإلكتروني',
 'This signature is mine and I added it myself. I agree to use it electronically in this app. When I save, confirm, approve, send or acknowledge something while signed in with my account, the app signs that record with my name, post and signature and the date and time. I accept that this has the same effect as my signature by hand on paper, and I agree that the school keeps these records in electronic form.',
 'هذا التوقيع توقيعي وقد أضفته بنفسي. أوافق على استخدامه إلكترونيًا في هذا التطبيق. عندما أحفظ أو أؤكد أو أعتمد أو أرسل أو أقر بشيء وأنا مسجل الدخول بحسابي، يوقّع التطبيق ذلك السجل باسمي ووظيفتي وتوقيعي مع التاريخ والوقت. وأقبل أن يكون لذلك أثر توقيعي بخط اليد على الورق نفسه، وأوافق على أن تحتفظ المدرسة بهذه السجلات في صورة إلكترونية.'),
('ACCOUNT', 1, 2, true, 'My account and confidentiality', 'حسابي والسرية',
 'I use only my own account. I do not give anyone my password or my signed-in device, and I sign out on shared devices. I tell the school at once if I think someone else has used my account. I open and use information about students, guardians and staff only for my work, and I do not copy or share it outside the school or with anyone who does not need it.',
 'أستخدم حسابي الخاص فقط. ولا أعطي أحدًا كلمة المرور أو جهازًا مفتوحًا بحسابي، وأسجل الخروج من الأجهزة المشتركة. وأبلغ المدرسة فورًا إذا ظننت أن شخصًا آخر استخدم حسابي. ولا أطلع على معلومات الطلبة وأولياء الأمور والموظفين ولا أستخدمها إلا لعملي، ولا أنسخها ولا أشاركها خارج المدرسة أو مع من لا يحتاج إليها.'),
('PRIVACY', 1, 3, true, 'How the school uses my data', 'كيف تستخدم المدرسة بياناتي',
 'New Vision School keeps in this app my name, work email, posts, signature, sign-in times, the actions I take, and escalations and decisions about my work. It uses them to run the school, to keep evidence of work done and for staff records. My signature is shown only on records I signed, to people allowed to read those records. Human Resources can read my staff record. I can ask Human Resources to see my data and to correct mistakes in it.',
 'تحتفظ مدرسة الرؤية الحديثة في هذا التطبيق باسمي وبريدي الإلكتروني في العمل ووظائفي وتوقيعي وأوقات تسجيل الدخول والإجراءات التي أقوم بها، وما يتعلق بعملي من تصعيد وقرارات. وتستخدمها لإدارة المدرسة ولإثبات إنجاز العمل ولسجلات الموظفين. ولا يظهر توقيعي إلا على السجلات التي وقعتها، ولمن يحق له الاطلاع عليها. ويمكن للموارد البشرية الاطلاع على سجلي الوظيفي. ويمكنني أن أطلب من الموارد البشرية الاطلاع على بياناتي وتصحيح ما فيها من أخطاء.'),
('RECEIPT', 1, 4, false, 'Receipt', 'الإقرار بالاستلام',
 'I have received and read this. It does not mean that I agree with it.',
 'استلمت هذا وقرأته. ولا يعني ذلك أنني أوافق عليه.');

-- ---------------------------------------------------------------------------
-- Is this person ready to sign?
-- ---------------------------------------------------------------------------
create or replace function app.current_signature(p_staff uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.staff_signatures where staff_id = p_staff order by added_at desc limit 1
$$;

-- The latest version of each required text that the person has not accepted: ever, or in this school year.
create or replace function app.texts_due(p_staff uuid, p_this_year boolean) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(t.code || ':' || t.version order by t.position), '{}')
  from (select distinct on (code) * from public.acknowledgement_texts order by code, version desc) t
  where t.required and not exists (
    select 1 from public.acknowledgements a where a.staff_id = p_staff and a.code = t.code and a.version = t.version
      and (not p_this_year or a.academic_year_id is not distinct from app.current_year_id()))
$$;

-- ---------------------------------------------------------------------------
-- Signing: one place for every audit entry
-- ---------------------------------------------------------------------------
create or replace function app.audit_hash(a public.audit_log) returns text
language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(jsonb_build_array(a.id, extract(epoch from a.at), a.actor_staff_id, a.action, a.entity, a.entity_id,
    a.before, a.after, a.reason, a.signature_id)::text, 'UTF8')), 'hex')
$$;

-- Depth 1: written by a function itself (an import). Depth 2: the audit trigger of a change the person made.
-- Deeper: the change was made by another trigger, so it only follows from the person's change and is not signed.
-- An escalation is always issued by the app itself, whoever is signed in at that moment.
-- Reading is not signed: opened documents, sign-ins, and alerts or notices that were only seen.
create or replace function app.sign_entry() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.signature_id := null;
  if new.actor_staff_id is not null and pg_trigger_depth() <= 2
    and new.action not in ('view', 'sign_in', 'sign_out')
    and not (new.entity = 'duty_warnings' and new.action = 'insert')
    and not (new.entity in ('alert_receipts', 'staff_notices') and new.after ->> 'acknowledged_at' is not distinct from new.before ->> 'acknowledged_at')
  then
    new.signature_id := app.current_signature(new.actor_staff_id);
    -- The year is not checked here: applying a new year would stop itself. The app asks again each year.
    if new.signature_id is null
      or (new.entity not in ('staff_signatures', 'acknowledgements') and cardinality(app.texts_due(new.actor_staff_id, false)) > 0) then
      raise exception 'signature_required' using errcode = 'P0001';
    end if;
  end if;
  new.row_hash := app.audit_hash(new);
  return new;
end $$;

update public.audit_log a set row_hash = app.audit_hash(a) where row_hash is null;
alter table public.audit_log alter column row_hash set not null;
create trigger audit_log_sign before insert on public.audit_log for each row execute function app.sign_entry();

-- Records of evidence are only added to, never changed or removed.
create or replace function app.keep_evidence() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'record_is_permanent' using errcode = '42501';
end $$;
create trigger audit_log_keep before update or delete or truncate on public.audit_log for each statement execute function app.keep_evidence();
create trigger staff_signatures_keep before update or delete or truncate on public.staff_signatures for each statement execute function app.keep_evidence();
create trigger acknowledgements_keep before update or delete or truncate on public.acknowledgements for each statement execute function app.keep_evidence();
create trigger audit_seals_keep before update or delete or truncate on public.audit_seals for each statement execute function app.keep_evidence();
create trigger acknowledgements_audit after insert on public.acknowledgements for each row execute function app.audit_change();

-- ---------------------------------------------------------------------------
-- Adding a signature and accepting the texts
-- ---------------------------------------------------------------------------
create or replace function app.signature_state()
returns table (has_signature boolean, added_at timestamptz, due text[])
language sql stable security definer set search_path = '' as $$
  select s.id is not null, s.added_at, app.texts_due(me.id, true)
  from (select app.current_staff_id() as id) me
  left join public.staff_signatures s on s.id = app.current_signature(me.id)
  where me.id is not null
$$;

-- p_image: a PNG in base64, or null to keep the signature and only accept texts. p_texts: 'CODE:version' of each text accepted.
create or replace function app.sign_up(p_image text, p_method text, p_texts text[], p_language text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me    uuid := app.current_staff_id();
  v_image bytea;
  v_sha   text;
  v_id    uuid;
  v_text  text;
begin
  if v_me is null then raise exception 'not_authorised' using errcode = '42501'; end if;
  if not (app.texts_due(v_me, true) <@ coalesce(p_texts, '{}')) then raise exception 'texts_required' using errcode = 'P0001'; end if;
  if p_image is not null then
    begin
      v_image := decode(p_image, 'base64');
    exception when others then
      raise exception 'image_type' using errcode = 'P0001';
    end;
    if substring(v_image from 1 for 8) is distinct from '\x89504e470d0a1a0a'::bytea then raise exception 'image_type' using errcode = 'P0001'; end if;
    if octet_length(v_image) not between 60 and 204800 then raise exception 'image_size' using errcode = 'P0001'; end if;
    if coalesce(p_method, '') not in ('drawn', 'photo') then raise exception 'image_type' using errcode = 'P0001'; end if;
    v_sha := encode(sha256(v_image), 'hex');
    insert into public.staff_signatures (staff_id, method, image, sha256) values (v_me, p_method, v_image, v_sha) returning id into v_id;
    -- The audit entry names the picture by its fingerprint; the picture itself stays out of the log.
    insert into public.audit_log (actor_staff_id, action, entity, entity_id, after)
    values (v_me, 'insert', 'staff_signatures', v_id::text, jsonb_build_object('method', p_method, 'sha256', v_sha));
  elsif app.current_signature(v_me) is null then
    raise exception 'signature_missing' using errcode = 'P0001';
  end if;
  foreach v_text in array app.texts_due(v_me, true) loop
    insert into public.acknowledgements (staff_id, code, version, academic_year_id, language)
    values (v_me, split_part(v_text, ':', 1), split_part(v_text, ':', 2)::smallint, app.current_year_id(), case when p_language = 'ar' then 'ar' else 'en' end);
  end loop;
end $$;

create or replace function app.my_signature() returns table (image text, method text, added_at timestamptz, earlier int)
language sql stable security definer set search_path = '' as $$
  select encode(s.image, 'base64'), s.method, s.added_at,
    (select count(*)::int - 1 from public.staff_signatures e where e.staff_id = s.staff_id)
  from public.staff_signatures s where s.id = app.current_signature(app.current_staff_id())
$$;

-- "I have received and read this": only the person the escalation is about, once.
create or replace function app.acknowledge_warning(p_id uuid, p_language text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me      uuid := app.current_staff_id();
  v_version smallint;
begin
  if v_me is null or not exists (select 1 from public.duty_warnings where id = p_id and staff_id = v_me) then
    raise exception 'not_authorised' using errcode = '42501';
  end if;
  select max(version) into v_version from public.acknowledgement_texts where code = 'RECEIPT';
  if not exists (select 1 from public.acknowledgements where staff_id = v_me and ref_entity = 'duty_warnings' and ref_id = p_id) then
    insert into public.acknowledgements (staff_id, code, version, academic_year_id, ref_entity, ref_id, language)
    values (v_me, 'RECEIPT', v_version, app.current_year_id(), 'duty_warnings', p_id, case when p_language = 'ar' then 'ar' else 'en' end);
  end if;
  update public.staff_notices set acknowledged_at = now(), seen_at = coalesce(seen_at, now())
  where staff_id = v_me and ref = p_id::text and kind = 'warning' and acknowledged_at is null;
end $$;

-- ---------------------------------------------------------------------------
-- Showing signatures on a record
-- ---------------------------------------------------------------------------
-- The person's posts on a day, as printed under a signature.
create or replace function app.posts_on(p_staff uuid, p_on date) returns table (en text, ar text)
language sql stable security definer set search_path = '' as $$
  select string_agg(distinct r.name_en, ', '), string_agg(distinct r.name_ar, '، ')
  from public.role_assignments ra join public.roles r on r.code = ra.role_code
  where ra.staff_id = p_staff and ra.starts_on <= p_on and (ra.ends_on is null or ra.ends_on >= p_on)
    and exists (select 1 from public.academic_years y where y.id = ra.academic_year_id and (y.is_current or p_on between y.first_day and y.last_day))
$$;

-- May the signed-in person read this record? The same conditions as the table's access rule or its list function.
create or replace function app.record_visible(p_entity text, p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active_staff() and coalesce(case p_entity
    when 'attendance_registers' then (select app.can('attendance.check') or app.can('attendance.read', app.class_building(r.academic_year_id, r.class_code))
        or app.can('attendance.take', app.class_building(r.academic_year_id, r.class_code)) from public.attendance_registers r where r.id = p_id)
    when 'attendance_reports' then app.can('attendance.read')
    when 'bus_checks' then (select app.can('attendance.check') or app.can('bus.confirm') or app.can('attendance.read', b.building_code)
        or app.can('attendance.take', b.building_code) from public.bus_checks b where b.id = p_id)
    when 'late_arrivals' then (select app.can('attendance.check') or app.can('attendance.read', app.student_building(l.student_id))
        or app.can('attendance.take', app.student_building(l.student_id)) or (l.on_date = app.school_today() and app.on_duty('LATE_GATE'))
        from public.late_arrivals l where l.id = p_id)
    when 'parent_contacts' then (select app.can('contacts.read', app.student_building(c.student_id)) from public.parent_contacts c where c.id = p_id)
    when 'followup_cases' then app.can('followup.read', app.case_building(p_id))
    when 'followup_actions' then (select app.can('followup.read', app.case_building(a.case_id)) from public.followup_actions a where a.id = p_id)
    when 'lesson_registers' then (select app.can('lessons.read', app.class_building(r.academic_year_id, r.class_code))
        or app.is_my_lesson(r.academic_year_id, r.on_date, r.class_code, r.period, r.group_code) from public.lesson_registers r where r.id = p_id)
    when 'mark_deductions' then app.can('warnings.read') or exists (
        select 1 from public.mark_deductions d
        join public.subjects j on j.academic_year_id = d.academic_year_id and j.code = d.subject_code
        join public.student_enrolments se on se.academic_year_id = d.academic_year_id and se.student_id = d.student_id
        join public.classes c on c.academic_year_id = d.academic_year_id and c.code = se.class_code
        where d.id = p_id and (app.heads_department(d.academic_year_id, j.department_code, c.grade) or app.leads_department(d.academic_year_id, j.department_code)))
    when 'duty_warnings' then app.warning_visible(p_id)
    when 'acknowledgements' then exists (select 1 from public.acknowledgements a where a.id = p_id and (a.staff_id = app.current_staff_id()
        or app.can('warnings.hr') or app.can('staff.manage') or (a.ref_entity = 'duty_warnings' and app.warning_visible(a.ref_id))))
  end, false)
$$;

-- The signed entries of records: who signed, in which post, when, what was written, and the check code to
-- find the entry again. The picture comes once per signature (on its first row).
create or replace function app.record_signatures(p_entity text, p_ids uuid[])
returns table (entity_id text, staff_id uuid, name_en text, name_ar text, posts_en text, posts_ar text, signed_at timestamptz,
  fields text[], code text, signature_id uuid, image text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if cardinality(p_ids) > 2000 then raise exception 'too_many' using errcode = 'P0001'; end if;
  return query
    with entry as (
      select a.*, row_number() over (partition by a.signature_id order by a.id) as n
      from (select distinct u.x from unnest(p_ids) as u(x)) i
      join public.audit_log a on a.entity = p_entity and a.entity_id = i.x::text and a.signature_id is not null and a.action <> 'delete'
      where app.record_visible(p_entity, i.x)
    )
    select e.entity_id, e.actor_staff_id, s.name_en, s.name_ar, p.en, p.ar, e.at,
      array(select k.key from jsonb_each(e.after) k where k.value <> 'null' and k.value is distinct from e.before -> k.key),
      e.id || '-' || upper(left(e.row_hash, 8)), e.signature_id, case when e.n = 1 then encode(g.image, 'base64') end
    from entry e
    join public.staff s on s.id = e.actor_staff_id
    join public.staff_signatures g on g.id = e.signature_id
    left join lateral app.posts_on(e.actor_staff_id, (e.at at time zone 'Asia/Bahrain')::date) p on true
    order by e.id;
end $$;

-- ---------------------------------------------------------------------------
-- Sealing the log, and checking it
-- ---------------------------------------------------------------------------
-- Entries younger than ten minutes wait for the next night, so that a change still being saved is not missed.
create or replace function app.seal_audit() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_prev public.audit_seals;
  v_last bigint;
begin
  lock table public.audit_seals in exclusive mode;
  select * into v_prev from public.audit_seals order by id desc limit 1;
  select max(id) into v_last from public.audit_log where id > coalesce(v_prev.last_id, 0) and at < now() - interval '10 minutes';
  if v_last is null then return; end if;
  insert into public.audit_seals (first_id, last_id, entries, previous_hash, hash)
  select min(a.id), v_last, count(*), coalesce(v_prev.hash, ''),
    encode(sha256(convert_to(coalesce(v_prev.hash, '') || string_agg(app.audit_hash(a), '' order by a.id), 'UTF8')), 'hex')
  from public.audit_log a where a.id > coalesce(v_prev.last_id, 0) and a.id <= v_last;
end $$;

-- Works the newest p_last seals out again (null: all). broken_at: the first seal that no longer fits its entries.
create or replace function app.check_seals(p_last int)
returns table (checked int, entries bigint, sealed_at timestamptz, code text, broken_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app.can('audit.read') or app.can('warnings.hr')) then raise exception 'not_authorised' using errcode = '42501'; end if;
  return query
    with seal as (select s.*, lag(s.hash, 1, '') over (order by s.id) as before_hash, lag(s.last_id, 1, 0::bigint) over (order by s.id) as from_id
                  from public.audit_seals s),
    chosen as (select * from seal order by seal.id desc limit p_last),
    result as (
      select c.id, c.sealed_at, c.entries, c.hash,
        c.hash = encode(sha256(convert_to(c.before_hash || coalesce((select string_agg(app.audit_hash(a), '' order by a.id)
          from public.audit_log a where a.id > c.from_id and a.id <= c.last_id), ''), 'UTF8')), 'hex')
        and c.previous_hash = c.before_hash as fits
      from chosen c)
    select count(*)::int, coalesce(sum(r.entries), 0)::bigint, max(r.sealed_at),
      (select upper(left(x.hash, 16)) from result x order by x.id desc limit 1), min(r.sealed_at) filter (where not r.fits)
    from result r;
end $$;

-- A check code from a printed form: who signed what kind of record, and whether the entry is unchanged. No contents.
create or replace function app.check_code(p_code text)
returns table (name_en text, name_ar text, signed_at timestamptz, entity text, entity_id text, unchanged boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_code text := upper(trim(p_code));
begin
  if not (app.can('audit.read') or app.can('warnings.hr')) then raise exception 'not_authorised' using errcode = '42501'; end if;
  if v_code !~ '^[0-9]{1,15}-[0-9A-F]{8}$' then return; end if;
  return query
    select s.name_en, s.name_ar, a.at, a.entity, a.entity_id, app.audit_hash(a) = a.row_hash
    from public.audit_log a join public.staff s on s.id = a.actor_staff_id
    where a.id = split_part(v_code, '-', 1)::bigint and a.signature_id is not null and upper(left(a.row_hash, 8)) = split_part(v_code, '-', 2);
end $$;

-- Who has not signed up yet. No pictures.
create or replace function app.signature_overview()
returns table (staff_id uuid, name_en text, name_ar text, posts_en text, posts_ar text, added_at timestamptz, due text[])
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app.can('staff.manage') or app.can('warnings.hr')) then raise exception 'not_authorised' using errcode = '42501'; end if;
  return query
    select s.id, s.name_en, s.name_ar, p.en, p.ar, g.added_at, app.texts_due(s.id, true)
    from public.staff s
    left join public.staff_signatures g on g.id = app.current_signature(s.id)
    left join lateral app.posts_on(s.id, app.school_today()) p on true
    where s.active order by (g.id is not null), s.name_en;
end $$;

-- ---------------------------------------------------------------------------
-- Execute rights and public wrappers
-- ---------------------------------------------------------------------------
revoke all on function app.current_signature(uuid), app.texts_due(uuid, boolean), app.audit_hash(public.audit_log), app.sign_entry(), app.keep_evidence(),
  app.signature_state(), app.sign_up(text, text, text[], text), app.my_signature(), app.acknowledge_warning(uuid, text), app.posts_on(uuid, date),
  app.record_visible(text, uuid), app.record_signatures(text, uuid[]), app.seal_audit(), app.check_seals(int), app.check_code(text), app.signature_overview()
  from public, anon, authenticated;
grant execute on function app.signature_state(), app.sign_up(text, text, text[], text), app.my_signature(), app.acknowledge_warning(uuid, text),
  app.record_signatures(text, uuid[]), app.check_seals(int), app.check_code(text), app.signature_overview() to authenticated;

create or replace function public.signature_state() returns table (has_signature boolean, added_at timestamptz, due text[])
language sql stable security invoker set search_path = '' as $$ select * from app.signature_state() $$;
create or replace function public.sign_up(p_image text, p_method text, p_texts text[], p_language text) returns void
language sql security invoker set search_path = '' as $$ select app.sign_up(p_image, p_method, p_texts, p_language) $$;
create or replace function public.my_signature() returns table (image text, method text, added_at timestamptz, earlier int)
language sql stable security invoker set search_path = '' as $$ select * from app.my_signature() $$;
create or replace function public.acknowledge_warning(p_id uuid, p_language text) returns void
language sql security invoker set search_path = '' as $$ select app.acknowledge_warning(p_id, p_language) $$;
create or replace function public.record_signatures(p_entity text, p_ids uuid[])
returns table (entity_id text, staff_id uuid, name_en text, name_ar text, posts_en text, posts_ar text, signed_at timestamptz,
  fields text[], code text, signature_id uuid, image text)
language sql stable security invoker set search_path = '' as $$ select * from app.record_signatures(p_entity, p_ids) $$;
create or replace function public.check_seals(p_last int default 7)
returns table (checked int, entries bigint, sealed_at timestamptz, code text, broken_at timestamptz)
language sql stable security invoker set search_path = '' as $$ select * from app.check_seals(p_last) $$;
create or replace function public.check_code(p_code text)
returns table (name_en text, name_ar text, signed_at timestamptz, entity text, entity_id text, unchanged boolean)
language sql stable security invoker set search_path = '' as $$ select * from app.check_code(p_code) $$;
create or replace function public.signature_overview()
returns table (staff_id uuid, name_en text, name_ar text, posts_en text, posts_ar text, added_at timestamptz, due text[])
language sql stable security invoker set search_path = '' as $$ select * from app.signature_overview() $$;

revoke all on function public.signature_state(), public.sign_up(text, text, text[], text), public.my_signature(), public.acknowledge_warning(uuid, text),
  public.record_signatures(text, uuid[]), public.check_seals(int), public.check_code(text), public.signature_overview() from public, anon;
grant execute on function public.signature_state(), public.sign_up(text, text, text[], text), public.my_signature(), public.acknowledge_warning(uuid, text),
  public.record_signatures(text, uuid[]), public.check_seals(int), public.check_code(text), public.signature_overview() to authenticated;

-- Every night at 23:30 Bahrain time (20:30 UTC).
select cron.schedule('nvs-seal-audit', '30 20 * * *', 'select app.seal_audit()');
