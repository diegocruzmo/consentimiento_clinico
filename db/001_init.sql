CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE doctors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE,
  full_name text NOT NULL,
  password_hash text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  procedure_type text NOT NULL,
  body text NOT NULL,
  created_by uuid NOT NULL REFERENCES doctors(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid NOT NULL REFERENCES doctors(id),
  template_id uuid REFERENCES templates(id),
  title text NOT NULL,
  procedure_type text NOT NULL,
  body_snapshot text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  token_ciphertext text NOT NULL,
  expires_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','SUBMITTED')),
  patient_name text,
  patient_document text,
  authorizer_name text,
  authorizer_document text,
  relationship text,
  consent_date date,
  submitted_at timestamptz,
  pdf_path text UNIQUE,
  photo_path text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT submitted_complete CHECK (
    (status = 'PENDING' AND submitted_at IS NULL AND pdf_path IS NULL)
    OR (status = 'SUBMITTED' AND submitted_at IS NOT NULL AND pdf_path IS NOT NULL)
  )
);
CREATE INDEX consents_patient_document_idx ON consents(patient_document);
CREATE INDEX consents_authorizer_document_idx ON consents(authorizer_document);
CREATE INDEX consents_procedure_idx ON consents(procedure_type);
CREATE INDEX consents_submitted_idx ON consents(submitted_at DESC);
CREATE TABLE login_attempts (
  username text PRIMARY KEY,
  failures integer NOT NULL DEFAULT 0,
  last_failure timestamptz NOT NULL DEFAULT now()
);
