ALTER TABLE public.saved_lists
    ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
