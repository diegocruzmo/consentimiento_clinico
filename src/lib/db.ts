import pg from 'pg';

const globalDb = globalThis as unknown as { pool?: pg.Pool };
export const db =
  globalDb.pool ??
  new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.DATABASE_POOL_MAX ?? 8),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    // Tiempo límite del lado del cliente: compatible con PgBouncer/pooler de Neon
    // (evita enviar statement_timeout como parámetro de arranque, que PgBouncer rechaza).
    query_timeout: 15000,
  });
if (process.env.NODE_ENV !== 'production') globalDb.pool = db;

export type Role = 'medico' | 'admin_clinica' | 'auditor';
export type ConsentStatus = 'PENDING' | 'SUBMITTED' | 'REVOKED';

export type Doctor = { id: string; full_name: string; username: string; role: Role };

export type Consent = {
  id: string; doctor_id: string; template_id: string | null; title: string; procedure_type: string;
  body_snapshot: string; status: ConsentStatus; expires_at: Date; created_at: Date; submitted_at: Date | null;
  patient_name: string | null; patient_document: string | null; authorizer_name: string | null;
  authorizer_document: string | null; relationship: string | null; consent_date: Date | string | null;
  pdf_path: string | null; photo_path: string | null; pdf_sha256: string | null; photo_sha256: string | null;
  signature_method: 'drawn' | 'typed' | null; submitted_ip: string | null; submitted_user_agent: string | null;
  data_policy_version: string | null; data_authorization_at: Date | null;
  revoked_at: Date | null; revoked_by: string | null; revoked_reason: string | null;
  retention_until: Date | null; legal_hold: boolean; token_rotated_at: Date | null;
};

export type AuditEntry = {
  id: string; occurred_at: Date; actor_type: 'doctor' | 'patient' | 'system'; actor_id: string | null;
  actor_label: string | null; action: string; consent_id: string | null; ip: string | null;
  user_agent: string | null; detail: Record<string, unknown>;
};
