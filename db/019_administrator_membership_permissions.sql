-- Administrator management is authorized by the API; keep the runtime role
-- limited to the membership columns needed by invite/edit/status operations.
-- Do not grant DELETE, ownership or any schema privileges.
GRANT INSERT (user_id, role, school_id, enabled), UPDATE (role, school_id, enabled)
ON TABLE public.memberships TO amanah_app;
