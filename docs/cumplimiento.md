# Qué falta antes de tratar datos reales

Este documento no es asesoría jurídica. Es la lista de lo que la aplicación **no** puede resolver sola y de las referencias que conviene poner sobre la mesa con el asesor de la clínica. Colombia, normativa vigente a septiembre de 2026.

## 1. Lo que la aplicación ya hace

| Requisito | Estado |
| --- | --- |
| Acceso restringido por médico y rol | implementado |
| Registro de auditoría de accesos y cambios | implementado (`audit_log`) |
| Autorización de tratamiento separada del consentimiento clínico | implementado, con versión grabada en cada registro |
| Aviso de privacidad mostrado antes de autorizar | implementado, **texto por defecto en borrador** |
| Copia del documento para el titular | implementado (enlace de vida corta) |
| Revocatoria del consentimiento con constancia | implementado, sin borrar el original |
| Integridad verificable del PDF (SHA-256) | implementado |
| Evidencia del acto de firma (fecha, IP, agente, método) | implementado |
| Fecha límite de conservación por registro | implementado (`retention_until`) |

## 2. Lo que debe decidir y aprobar la clínica

1. **Texto del aviso de privacidad y de la autorización.** Los textos de `src/lib/clinic.ts` son un borrador técnico. La clínica debe redactar los suyos, aprobarlos y fijarlos por variables de entorno, subiendo `DATA_POLICY_VERSION` en cada cambio. La autorización debe ser previa, expresa e informada, y para datos sensibles debe advertirse que su entrega es facultativa.
2. **Texto de las plantillas de consentimiento.** Procedimiento, riesgos, alternativas, consecuencias de no realizarlo y derecho a revocar. Es contenido clínico y jurídico, no técnico.
3. **Identidad, capacidad y representación.** Hoy cualquiera con el enlace puede diligenciar el formulario y la cédula es texto libre. Hay que definir: cómo se valida la identidad de quien firma, qué se hace con menores de edad, y qué prueba de representación se exige. Si la respuesta es «se verifica presencialmente antes de enviar el enlace», escríbelo en el procedimiento interno.
4. **Finalidad de la fotografía.** Si es foto de la cédula, es un dato adicional que necesita finalidad y justificación propias. Si no se usa para nada, quítala.
5. **Contrato de transmisión de datos con el proveedor de nube.** Los proveedores de base de datos y almacenamiento (p. ej. Neon y Backblaze B2 / Cloudflare R2 / AWS S3) actúan como encargados del tratamiento. Hace falta el contrato correspondiente (DPA) y mencionarlos en el aviso de privacidad. Sobre la transferencia internacional, la Circular Externa 005 de 2017 de la SIC incluye a Estados Unidos en su lista de países con nivel adecuado de protección, lo que hace viable alojar allí; conviene confirmar la región de ambos servicios y dejarlo documentado.
6. **Registro Nacional de Bases de Datos (RNBD).** Deben inscribirse las sociedades y entidades sin ánimo de lucro con activos totales superiores a 100.000 UVT, y las personas jurídicas de naturaleza pública. Verifica si la clínica entra.
7. **Copias de seguridad y restauración.** La historia clínica se conserva **mínimo 15 años desde la última atención** (Resolución 839 de 2017, que modificó la Resolución 1995 de 1999): 5 años en archivo de gestión y 10 en archivo central, con términos duplicados para víctimas de violaciones de derechos humanos o infracciones graves al DIH. Una sola copia en un bucket no sostiene ese plazo. Hace falta política de respaldo, prueba periódica de restauración y plan para el caso de liquidación o cambio de proveedor.
8. **Procedimiento de eliminación.** Cuando venza el plazo, la eliminación exige valoración documental y la publicación de avisos previos. La aplicación marca `retention_until` y `legal_hold` pero **no borra nada**: el procedimiento es documental y debe quedar por escrito.
9. **Canal de habeas data.** `CLINIC_PRIVACY_CONTACT` debe apuntar a un canal real y atendido, con tiempos de respuesta a consultas y reclamos.
10. **Política de incidentes.** Quién detecta, quién decide, a quién se notifica y en qué plazo.

## 3. Sobre el valor probatorio de la firma

La firma dibujada o escrita, acompañada de la fecha, la IP, el agente y el resumen SHA-256, es una firma electrónica. Bajo la Ley 527 de 1999 y el Decreto 2364 de 2012 su valor depende de que el método sea confiable y apropiado para el fin, y de que permita vincular al firmante con el documento. Eso se evalúa caso por caso.

Si la clínica necesita una posición más fuerte, en orden de costo creciente:

1. **Estampado cronológico** del `pdf_sha256` por una entidad de certificación acreditada por la ONAC. Cambia poco el flujo.
2. **Firma digital certificada** del PDF. Da presunción legal, pero exige certificado y cambia la experiencia del paciente.
3. **Verificación de identidad previa** (documento validado contra una fuente) antes de habilitar el enlace.

## 4. Referencias

- Ley Estatutaria 1581 de 2012 y normas que la desarrollan (Decreto 1074 de 2015, Título 26). Hay una reforma en trámite (Proyecto de Ley Estatutaria 282 de 2026 Cámara) que se acerca al estándar del RGPD; conviene diseñar pensando en él.
- Circular Externa 005 de 2017 de la SIC: países con nivel adecuado de protección.
- Decreto 090 de 2018: ámbito del RNBD.
- Ley 23 de 1981 y Resolución 1995 de 1999: historia clínica y su reserva.
- Resolución 839 de 2017: retención, conservación y disposición final.
- Ley 527 de 1999 y Decreto 2364 de 2012: mensajes de datos y firma electrónica.
- Ley 1751 de 2015: derecho del paciente a la información.
