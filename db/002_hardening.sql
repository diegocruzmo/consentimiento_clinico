-- 002_hardening.sql
-- Control de acceso por médico, auditoría, revocatoria, integridad del PDF y retención.
-- Idempotente: puede ejecutarse sobre una base creada con 001_init.sql.

-- 1. Roles de usuario ---------------------------------------------------------
ALTER TABLE doctors ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'medico';
ALTER TABLE doctors DROP CONSTRAINT IF EXISTS doctors_role_check;
ALTER TABLE doctors ADD CONSTRAINT doctors_role_check
  CHECK (role IN ('medico', 'admin_clinica', 'auditor'));

-- 2. Sesiones revocables ------------------------------------------------------
CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  ip text,
  user_agent text
);
CREATE INDEX IF NOT EXISTS sessions_doctor_idx ON sessions(doctor_id);
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions(expires_at);

-- 3. Registro de auditoría ----------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_log (
  id bigserial PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_type text NOT NULL CHECK (actor_type IN ('doctor', 'patient', 'system')),
  actor_id uuid,
  actor_label text,
  action text NOT NULL,
  consent_id uuid,
  ip text,
  user_agent text,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS audit_log_consent_idx ON audit_log(consent_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS audit_log_actor_idx ON audit_log(actor_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS audit_log_time_idx ON audit_log(occurred_at DESC);

-- 4. Límite de intentos genérico (por IP y por usuario) -----------------------
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket text PRIMARY KEY,
  hits integer NOT NULL DEFAULT 0,
  window_start timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rate_limits_window_idx ON rate_limits(window_start);

-- 5. Consentimientos: integridad, evidencia, revocatoria y retención ----------
ALTER TABLE consents ADD COLUMN IF NOT EXISTS pdf_sha256 text;
ALTER TABLE consents ADD COLUMN IF NOT EXISTS photo_sha256 text;
ALTER TABLE consents ADD COLUMN IF NOT EXISTS signature_method text;
ALTER TABLE consents ADD COLUMN IF NOT EXISTS submitted_ip text;
ALTER TABLE consents ADD COLUMN IF NOT EXISTS submitted_user_agent text;
ALTER TABLE consents ADD COLUMN IF NOT EXISTS data_policy_version text;
ALTER TABLE consents ADD COLUMN IF NOT EXISTS data_authorization_at timestamptz;
ALTER TABLE consents ADD COLUMN IF NOT EXISTS revoked_at timestamptz;
ALTER TABLE consents ADD COLUMN IF NOT EXISTS revoked_by uuid REFERENCES doctors(id);
ALTER TABLE consents ADD COLUMN IF NOT EXISTS revoked_reason text;
ALTER TABLE consents ADD COLUMN IF NOT EXISTS retention_until timestamptz;
ALTER TABLE consents ADD COLUMN IF NOT EXISTS legal_hold boolean NOT NULL DEFAULT false;
ALTER TABLE consents ADD COLUMN IF NOT EXISTS token_rotated_at timestamptz;

-- El enlace en claro ya no se conserva: un volcado de la base más el secreto
-- entregaría todos los enlaces vigentes. Para recuperar un enlace se rota.
ALTER TABLE consents DROP COLUMN IF EXISTS token_ciphertext;

ALTER TABLE consents DROP CONSTRAINT IF EXISTS consents_status_check;
ALTER TABLE consents ADD CONSTRAINT consents_status_check
  CHECK (status IN ('PENDING', 'SUBMITTED', 'REVOKED'));

ALTER TABLE consents DROP CONSTRAINT IF EXISTS submitted_complete;
ALTER TABLE consents ADD CONSTRAINT submitted_complete CHECK (
  (status = 'PENDING'   AND submitted_at IS NULL     AND pdf_path IS NULL     AND revoked_at IS NULL)
  OR (status = 'SUBMITTED' AND submitted_at IS NOT NULL AND pdf_path IS NOT NULL AND revoked_at IS NULL)
  OR (status = 'REVOKED'   AND submitted_at IS NOT NULL AND pdf_path IS NOT NULL AND revoked_at IS NOT NULL)
);

-- 6. Búsqueda por cédula independiente del formato (puntos, guiones, mayúsculas)
ALTER TABLE consents ADD COLUMN IF NOT EXISTS patient_document_key text
  GENERATED ALWAYS AS (lower(regexp_replace(coalesce(patient_document, ''), '[^0-9A-Za-z]', '', 'g'))) STORED;
ALTER TABLE consents ADD COLUMN IF NOT EXISTS authorizer_document_key text
  GENERATED ALWAYS AS (lower(regexp_replace(coalesce(authorizer_document, ''), '[^0-9A-Za-z]', '', 'g'))) STORED;
CREATE INDEX IF NOT EXISTS consents_patient_key_idx ON consents(patient_document_key);
CREATE INDEX IF NOT EXISTS consents_authorizer_key_idx ON consents(authorizer_document_key);
CREATE INDEX IF NOT EXISTS consents_doctor_idx ON consents(doctor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS consents_retention_idx ON consents(retention_until);

-- 7. Plantillas: autoría visible ---------------------------------------------
CREATE INDEX IF NOT EXISTS templates_created_by_idx ON templates(created_by);
