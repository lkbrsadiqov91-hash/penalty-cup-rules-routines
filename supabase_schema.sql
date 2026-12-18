-- Rules & Routines Penalty Cup - Supabase PostgreSQL Schema (v2 Multilingual + Accounts)
-- Run this in your Supabase Project -> SQL Editor

create table if not exists public.teachers (
    id text primary key,
    username text not null unique,
    display_name text not null,
    password_hash text not null,
    created_at timestamptz not null default now()
);

create table if not exists public.students (
    id text primary key,
    teacher_id text not null references public.teachers(id) on delete cascade,
    name text not null,
    username text not null unique,
    pin_code text not null,
    password_hash text not null,
    season_goals integer not null default 0,
    season_attempts integer not null default 0,
    created_at timestamptz not null default now()
);

create index if not exists idx_students_teacher on public.students (teacher_id);
create index if not exists idx_students_username on public.students (username);
create index if not exists idx_students_ranking on public.students (season_goals desc, season_attempts asc, name asc);

create table if not exists public.sessions (
    token text primary key,
    role text not null check (role in ('teacher', 'student')),
    user_id text not null,
    teacher_id text not null references public.teachers(id) on delete cascade,
    expires_at timestamptz not null,
    created_at timestamptz not null default now()
);

create index if not exists idx_sessions_user on public.sessions (user_id);

create table if not exists public.questions (
    id text primary key,
    teacher_id text references public.teachers(id) on delete cascade,
    format text not null check (format in ('typed', 'mcq', 'tf')),
    topic_i18n jsonb not null default '{}'::jsonb,
    prompt_i18n jsonb not null default '{}'::jsonb,
    options_i18n jsonb not null default '{}'::jsonb,
    correct_answer_i18n jsonb not null default '{}'::jsonb,
    explanation_i18n jsonb not null default '{}'::jsonb,
    is_default boolean not null default false,
    created_at timestamptz not null default now()
);

create index if not exists idx_questions_format on public.questions (format);
create index if not exists idx_questions_teacher on public.questions (teacher_id);

create table if not exists public.daily_shots (
    id text primary key,
    student_id text not null references public.students(id) on delete cascade,
    shot_date text not null,
    question_id text,
    focus_zone text not null default 'prepared',
    lang text not null default 'en',
    submitted_answer text not null default '',
    is_correct boolean not null default false,
    scored_goal boolean not null default false,
    created_at timestamptz not null default now(),
    constraint uq_daily_shot_per_student_date unique (student_id, shot_date)
);

create index if not exists idx_daily_shots_date on public.daily_shots (shot_date);

create table if not exists public.app_settings (
    key text primary key,
    value jsonb not null,
    updated_at timestamptz not null default now()
);

insert into public.app_settings (key, value)
values ('noise_threshold', '65'::jsonb)
on conflict (key) do nothing;
