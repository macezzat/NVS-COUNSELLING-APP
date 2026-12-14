-- Placeholder 2026-27 year (key dates from sheet Year, 00-FRM-03) until the workbook import
-- (build step 3) replaces it. Re-runnable.
insert into public.academic_years (name, staff_return, first_day, last_day, is_current)
values ('2026-2027', '2026-08-16', '2026-08-30', '2027-06-24', true)
on conflict (name) do update set is_current = true;
