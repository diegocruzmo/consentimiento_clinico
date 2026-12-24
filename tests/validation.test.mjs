import { test } from 'node:test';
import assert from 'node:assert/strict';
import { submissionSchema, revokeSchema, consentDateInRange, decodeImage } from '../src/lib/validation.ts';

const PNG = 'data:image/png;base64,' + Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]).toString('base64');
const base = {
  patientName: 'Ana María Pérez', patientDocument: '1.020.304-5',
  authorizerName: 'Ana María Pérez', authorizerDocument: '1.020.304-5',
  relationship: 'paciente', consentDate: '2026-03-10',
  signature: PNG, signatureMethod: 'drawn', accepted: true, dataAuthorization: true,
};

test('el envío completo es válido', () => {
  assert.equal(submissionSchema.safeParse(base).success, true);
});

test('faltar cualquiera de las dos autorizaciones invalida el envío', () => {
  assert.equal(submissionSchema.safeParse({ ...base, accepted: false }).success, false);
  assert.equal(submissionSchema.safeParse({ ...base, dataAuthorization: false }).success, false);
  const sinAutorizacion = { ...base };
  delete sinAutorizacion.dataAuthorization;
  assert.equal(submissionSchema.safeParse(sinAutorizacion).success, false);
});

test('el método de firma debe ser uno de los soportados', () => {
  assert.equal(submissionSchema.safeParse({ ...base, signatureMethod: 'typed' }).success, true);
  assert.equal(submissionSchema.safeParse({ ...base, signatureMethod: 'scanned' }).success, false);
});

test('la revocatoria exige un motivo con contenido', () => {
  assert.equal(revokeSchema.safeParse({ reason: 'corto' }).success, false);
  assert.equal(revokeSchema.safeParse({ reason: 'La paciente lo solicitó por escrito' }).success, true);
});

test('la fecha no puede ser anterior al enlace ni posterior a hoy', () => {
  const created = new Date('2026-03-10T15:00:00Z');
  const now = new Date('2026-03-15T15:00:00Z');
  assert.equal(consentDateInRange('2026-03-12', created, now), true);
  assert.equal(consentDateInRange('2026-03-10', created, now), true);
  assert.equal(consentDateInRange('2026-03-15', created, now), true);
  assert.equal(consentDateInRange('2026-03-09', created, now), false, 'antedatada');
  assert.equal(consentDateInRange('2026-03-16', created, now), false, 'posdatada');
});

test('decodeImage rechaza contenidos que no coinciden con el tipo declarado', () => {
  assert.equal(decodeImage(PNG, 1000).type, 'image/png');
  const mintiendo = 'data:image/jpeg;base64,' + Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString('base64');
  assert.throws(() => decodeImage(mintiendo, 1000));
  assert.throws(() => decodeImage('data:text/html;base64,aGk=', 1000));
  assert.throws(() => decodeImage(PNG, 4), /size/);
});
