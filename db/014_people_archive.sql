-- Reversible deletion keeps employee/student identifiers and historical records intact.
ALTER TABLE employees ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE students ADD COLUMN IF NOT EXISTS archived_at timestamptz;
