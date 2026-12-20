-- Additive student biodata migration. Existing students and all relations are retained.
ALTER TABLE students
 ADD COLUMN IF NOT EXISTS nis text,
 ADD COLUMN IF NOT EXISTS nisn text,
 ADD COLUMN IF NOT EXISTS gender text CHECK(gender IN ('L','P')),
 ADD COLUMN IF NOT EXISTS birth_place text,
 ADD COLUMN IF NOT EXISTS birth_date date,
 ADD COLUMN IF NOT EXISTS address text,
 ADD COLUMN IF NOT EXISTS guardian_name text,
 ADD COLUMN IF NOT EXISTS guardian_phone text,
 ADD COLUMN IF NOT EXISTS guardian_relation text,
 ADD COLUMN IF NOT EXISTS guardian_email text,
 ADD COLUMN IF NOT EXISTS enrolled_on date;
CREATE UNIQUE INDEX IF NOT EXISTS students_school_nis_unique ON students(school_id,lower(nis)) WHERE nis IS NOT NULL AND nis<>'';
CREATE UNIQUE INDEX IF NOT EXISTS students_school_nisn_unique ON students(school_id,nisn) WHERE nisn IS NOT NULL AND nisn<>'';
