-- A Cosora-Admin role for the tech team (Mitra, 2026-12-17: "make a seperate alerts option and all the alerts should
-- come there and the tech team should have access to that"). Its own migration: Postgres won't let a new enum value be
-- used in the transaction that adds it. What the role may do is 20261217120100.

alter type public.admin_role_type add value if not exists 'tech_team';
