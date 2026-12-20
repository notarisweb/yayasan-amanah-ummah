-- Additive migration. Preserve employee IDs, account links, schedules and attendance.
ALTER TABLE employees
 ADD COLUMN IF NOT EXISTS nip text,
 ADD COLUMN IF NOT EXISTS gender text CHECK(gender IN ('L','P')),
 ADD COLUMN IF NOT EXISTS birth_place text,
 ADD COLUMN IF NOT EXISTS birth_date date,
 ADD COLUMN IF NOT EXISTS address text,
 ADD COLUMN IF NOT EXISTS whatsapp text,
 ADD COLUMN IF NOT EXISTS email text;
CREATE UNIQUE INDEX IF NOT EXISTS employees_school_nip_unique ON employees(school_id,lower(nip)) WHERE nip IS NOT NULL AND nip<>'';
