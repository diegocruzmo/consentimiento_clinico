import { z } from 'zod';

export const templateSchema = z.object({
  title: z.string().trim().min(4).max(160),
  procedureType: z.string().trim().min(3).max(160),
  body: z.string().trim().min(40).max(20000),
});

export const newConsentSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('template'), templateId: z.uuid(), daysValid: z.number().int().min(1).max(30) }),
  z.object({
    mode: z.literal('custom'),
    title: templateSchema.shape.title,
    procedureType: templateSchema.shape.procedureType,
    body: templateSchema.shape.body,
    daysValid: z.number().int().min(1).max(30),
  }),
]);

export const submissionSchema = z.object({
  patientName: z.string().trim().min(3).max(160),
  patientDocument: z.string().trim().regex(/^[0-9A-Za-z.-]{4,30}$/),
  authorizerName: z.string().trim().min(3).max(160),
  authorizerDocument: z.string().trim().regex(/^[0-9A-Za-z.-]{4,30}$/),
  relationship: z.string().trim().min(2).max(90),
  consentDate: z.iso.date(),
  signature: z.string().max(900000),
  signatureMethod: z.enum(['drawn', 'typed']),
  photo: z.string().max(6500000).optional(),
  /** Consentimiento informado del procedimiento. */
  accepted: z.literal(true),
  /** Autorización de tratamiento de datos, separada y exigida por la Ley 1581. */
  dataAuthorization: z.literal(true),
});

export const revokeSchema = z.object({ reason: z.string().trim().min(10).max(500) });

/**
 * La fecha declarada por el titular no puede ser anterior a la creación del
 * enlace ni posterior a hoy: sin este límite se podría antedatar un consentimiento.
 */
export function consentDateInRange(value: string, createdAt: Date, now = new Date()) {
  const day = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(date);
  return value >= day(createdAt) && value <= day(now);
}

export function decodeImage(dataUrl: string, limit: number): { bytes: Uint8Array; type: 'image/png' | 'image/jpeg' } {
  const match = /^data:(image\/png|image\/jpeg);base64,([a-zA-Z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw new Error('Invalid image format');
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > limit) throw new Error('Image exceeds allowed size');
  const png = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (match[1] === 'image/png' && png) return { bytes, type: 'image/png' };
  if (match[1] === 'image/jpeg' && jpg) return { bytes, type: 'image/jpeg' };
  throw new Error('Image contents do not match its type');
}
