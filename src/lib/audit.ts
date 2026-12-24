import type { PoolClient } from 'pg';
import { db, type AuditEntry } from './db';

export type AuditInput = {
  actorType: 'doctor' | 'patient' | 'system';
  actorId?: string | null;
  actorLabel?: string | null;
  action: string;
  consentId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  detail?: Record<string, unknown>;
};

/**
 * Registra un hecho auditable. Acepta un cliente para que el envío del paciente
 * y su rastro queden en la misma transacción. Fuera de transacción nunca lanza:
 * un fallo de auditoría no debe impedir una descarga legítima, pero sí se reporta.
 */
export async function record(input: AuditInput, client?: PoolClient) {
  const params = [
    input.actorType,
    input.actorId ?? null,
    input.actorLabel ?? null,
    input.action,
    input.consentId ?? null,
    input.ip ?? null,
    (input.userAgent ?? null)?.slice(0, 400) ?? null,
    JSON.stringify(input.detail ?? {}),
  ];
  const sql =
    'INSERT INTO audit_log(actor_type, actor_id, actor_label, action, consent_id, ip, user_agent, detail) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)';
  if (client) return void (await client.query(sql, params));
  try {
    await db.query(sql, params);
  } catch (error) {
    console.error('audit_log write failed', { action: input.action, error });
  }
}

export async function forConsent(consentId: string, limit = 50) {
  const result = await db.query<AuditEntry>(
    'SELECT * FROM audit_log WHERE consent_id=$1 ORDER BY occurred_at DESC LIMIT $2',
    [consentId, limit]
  );
  return result.rows;
}
