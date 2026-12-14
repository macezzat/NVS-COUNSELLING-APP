-- Task 39: the substitutions officer (cover.manage) needs to see who supervises which building
-- and choose a cover from the active staff list.
create policy "cover officers read active staff" on public.staff
  for select to authenticated using (active and (select app.can('cover.manage')));
create policy "cover officers read role assignments" on public.role_assignments
  for select to authenticated using ((select app.can('cover.manage')));
