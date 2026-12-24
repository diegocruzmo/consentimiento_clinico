/**
 * Identidad del responsable del tratamiento y textos legales.
 *
 * IMPORTANTE: los textos por defecto son un BORRADOR TÉCNICO. Antes de tratar
 * datos reales, la clínica debe redactar y aprobar su propio aviso de privacidad
 * y su autorización de tratamiento, y fijarlos por variables de entorno.
 */
export const clinic = {
  name: process.env.CLINIC_NAME ?? 'Clínica (sin configurar)',
  nit: process.env.CLINIC_NIT ?? '',
  address: process.env.CLINIC_ADDRESS ?? '',
  privacyContact: process.env.CLINIC_PRIVACY_CONTACT ?? '',
  privacyUrl: process.env.CLINIC_PRIVACY_URL ?? '',
  retentionYears: Number(process.env.CLINIC_RETENTION_YEARS ?? 15),
  /** Cambia esta versión cada vez que cambie el texto: queda grabada en cada consentimiento. */
  policyVersion: process.env.DATA_POLICY_VERSION ?? 'borrador-1',
};

export const clinicIsConfigured = Boolean(
  process.env.CLINIC_NAME && process.env.CLINIC_PRIVACY_CONTACT && process.env.DATA_POLICY_VERSION
);

/** Texto mostrado al titular antes de autorizar el tratamiento de sus datos. */
export function privacyNotice() {
  const contact = clinic.privacyContact || '(canal de contacto sin configurar)';
  return [
    `Responsable del tratamiento: ${clinic.name}${clinic.nit ? ` (NIT ${clinic.nit})` : ''}${clinic.address ? `, ${clinic.address}` : ''}.`,
    'Finalidad: registrar y conservar el consentimiento informado como parte de la historia clínica, acreditar la atención prestada y atender requerimientos de autoridades competentes.',
    'Datos tratados: nombre, número de documento, parentesco, firma manuscrita digitalizada y, si la aporta, una fotografía. Son datos sensibles de salud; su entrega es voluntaria y usted no está obligado a autorizar el tratamiento de datos sensibles.',
    `Conservación: el documento hace parte de la historia clínica y se conserva por el término legal (mínimo ${clinic.retentionYears} años desde la última atención, Resolución 839 de 2017), por lo que la supresión no procede mientras corra ese plazo.`,
    'Encargados: la información se almacena en servicios de nube contratados por la clínica, que actúan como encargados bajo contrato de transmisión de datos.',
    `Derechos: puede conocer, actualizar, rectificar su información, revocar la autorización y presentar reclamos ante ${contact}${clinic.privacyUrl ? ` o en ${clinic.privacyUrl}` : ''}, y ante la Superintendencia de Industria y Comercio.`,
    'Marco legal: Ley 1581 de 2012 y normas que la desarrollan; Ley 23 de 1981 y Resolución 1995 de 1999 sobre historia clínica.',
  ];
}

export const dataAuthorizationLabel =
  'Autorizo de manera previa, expresa e informada a la clínica para tratar mis datos personales, incluidos datos sensibles de salud, en los términos del aviso de privacidad anterior.';

export const clinicalConsentLabel =
  'He leído la información del procedimiento, he podido resolver mis dudas y otorgo mi consentimiento informado con los datos y la firma que aquí entrego.';
