-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'EDITOR', 'VIEWER');

-- CreateEnum
CREATE TYPE "SdkKeyKind" AS ENUM ('SERVER', 'CLIENT');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('CREATE', 'UPDATE', 'KILL', 'ROLLBACK');

-- CreateTable
CREATE TABLE "workspaces" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(80) NOT NULL,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "environments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "key" VARCHAR(32) NOT NULL,
    "config_version" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "environments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "flags" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "key" VARCHAR(64) NOT NULL,
    "description" VARCHAR(280) NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "flags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "flag_configs" (
    "flag_id" UUID NOT NULL,
    "environment_id" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "rollout_bps" SMALLINT NOT NULL DEFAULT 0,
    "rules" JSONB NOT NULL DEFAULT '[]',
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "flag_configs_pkey" PRIMARY KEY ("flag_id","environment_id")
);

-- CreateTable
CREATE TABLE "sdk_keys" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "environment_id" UUID NOT NULL,
    "kind" "SdkKeyKind" NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "prefix" CHAR(8) NOT NULL,
    "key_hash" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),
    "last_used_at" TIMESTAMPTZ(3),

    CONSTRAINT "sdk_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" BIGSERIAL NOT NULL,
    "workspace_id" UUID NOT NULL,
    "flag_id" UUID NOT NULL,
    "environment_id" UUID NOT NULL,
    "actor_id" UUID,
    "action" "AuditAction" NOT NULL,
    "from_version" INTEGER,
    "to_version" INTEGER NOT NULL,
    "before" JSONB,
    "after" JSONB NOT NULL,
    "restored_from_id" BIGINT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "workspaces_is_demo_created_at_idx" ON "workspaces"("is_demo", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_workspace_id_idx" ON "users"("workspace_id");

-- CreateIndex
CREATE UNIQUE INDEX "environments_workspace_id_key_key" ON "environments"("workspace_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "flags_workspace_id_key_key" ON "flags"("workspace_id", "key");

-- CreateIndex
CREATE INDEX "flag_configs_environment_id_idx" ON "flag_configs"("environment_id");

-- CreateIndex
CREATE UNIQUE INDEX "sdk_keys_prefix_key" ON "sdk_keys"("prefix");

-- CreateIndex
CREATE INDEX "sdk_keys_environment_id_idx" ON "sdk_keys"("environment_id");

-- CreateIndex
CREATE INDEX "audit_events_flag_id_environment_id_id_idx" ON "audit_events"("flag_id", "environment_id", "id" DESC);

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "environments" ADD CONSTRAINT "environments_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flags" ADD CONSTRAINT "flags_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flag_configs" ADD CONSTRAINT "flag_configs_flag_id_fkey" FOREIGN KEY ("flag_id") REFERENCES "flags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flag_configs" ADD CONSTRAINT "flag_configs_environment_id_fkey" FOREIGN KEY ("environment_id") REFERENCES "environments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flag_configs" ADD CONSTRAINT "flag_configs_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sdk_keys" ADD CONSTRAINT "sdk_keys_environment_id_fkey" FOREIGN KEY ("environment_id") REFERENCES "environments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_flag_id_fkey" FOREIGN KEY ("flag_id") REFERENCES "flags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_environment_id_fkey" FOREIGN KEY ("environment_id") REFERENCES "environments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_restored_from_id_fkey" FOREIGN KEY ("restored_from_id") REFERENCES "audit_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-added CHECK constraints (Prisma schema cannot express these; migrate diff ignores them)
ALTER TABLE "users" ADD CONSTRAINT "users_email_lowercase" CHECK ("email" = lower("email"));

ALTER TABLE "environments" ADD CONSTRAINT "environments_key_format" CHECK ("key" ~ '^[a-z][a-z0-9-]*$');
ALTER TABLE "environments" ADD CONSTRAINT "environments_config_version_nonnegative" CHECK ("config_version" >= 0);

ALTER TABLE "flags" ADD CONSTRAINT "flags_key_format" CHECK ("key" ~ '^[a-z0-9][a-z0-9-]*$');

ALTER TABLE "flag_configs" ADD CONSTRAINT "flag_configs_rollout_bps_range" CHECK ("rollout_bps" BETWEEN 0 AND 10000);
ALTER TABLE "flag_configs" ADD CONSTRAINT "flag_configs_rules_is_array" CHECK (jsonb_typeof("rules") = 'array');
ALTER TABLE "flag_configs" ADD CONSTRAINT "flag_configs_version_positive" CHECK ("version" >= 1);

ALTER TABLE "sdk_keys" ADD CONSTRAINT "sdk_keys_key_hash_hex" CHECK ("key_hash" ~ '^[0-9a-f]{64}$');

ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_to_version_positive" CHECK ("to_version" >= 1);
-- CREATE is the only event without a prior state; every other action must record one.
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_before_matches_action" CHECK (
    ("action" = 'CREATE' AND "before" IS NULL AND "from_version" IS NULL)
    OR ("action" <> 'CREATE' AND "before" IS NOT NULL AND "from_version" IS NOT NULL)
);
-- One-way only: ON DELETE SET NULL may clear restored_from_id on a ROLLBACK row.
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_restore_only_on_rollback" CHECK (
    "restored_from_id" IS NULL OR "action" = 'ROLLBACK'
);
