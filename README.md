# Clara — consentimientos informados

Aplicación Next.js 16 / React 19 para una clínica con varios médicos: acceso de médicos con roles, plantillas, enlaces individuales de un solo uso, firma dibujada o escrita, foto opcional, PDF final con resumen de integridad, copia para el paciente, revocatoria y registro de auditoría. Interfaz en español.

> **Antes de usar datos reales**, lee [`docs/cumplimiento.md`](docs/cumplimiento.md). Hay decisiones que la aplicación no puede tomar por la clínica.
> Si ya tenías la versión anterior desplegada, lee [`docs/actualizacion.md`](docs/actualizacion.md): hay cambios que rompen compatibilidad.

## Requisitos

- Node.js 24 (mínimo 22.18) y npm.
- PostgreSQL (recomendado **Neon**, o cualquier PostgreSQL compatible).
- Un bucket privado compatible con **S3** (por ejemplo **Backblaze B2**, **Cloudflare R2**, **AWS S3** o **MinIO**) llamado `consent-documents` (o el nombre configurado en `S3_BUCKET`).
- HTTPS y un proxy de confianza delante de la aplicación en producción.

## Configuración

1. `npm install`
2. Copia `.env.example` a `.env.local` y complétalo. `AUTH_SECRET` se genera con `openssl rand -base64 48` y se guarda en un gestor de secretos; si cambia, todas las sesiones se cierran y **los enlaces pendientes dejan de resolverse**.
3. Completa las variables `CLINIC_*` y `DATA_POLICY_VERSION`. Sin ellas, el aviso de privacidad que ve el paciente queda marcado como borrador y no identifica al responsable del tratamiento.
4. Crea el bucket privado `consent-documents`. No habilites acceso anónimo: la aplicación sube y descarga a través del servidor, que verifica la sesión y el alcance del médico.
5. `npm run db:migrate` (con `node --env-file=.env.local` si no usas un gestor de entorno). Las migraciones se aplican en orden y solo una vez.
6. `npm run doctor:create`. La contraseña **no** se muestra al escribirla y se pide dos veces. Mínimo 12 caracteres. Elige el rol: `medico`, `admin_clinica` o `auditor`.
7. `npm run dev` y abre `http://localhost:3000/login`.
8. Al publicar, fija `APP_URL` con el dominio HTTPS real, replica las variables en el servidor y ejecuta la migración antes de arrancar la versión nueva.

Verificación sin credenciales: `npm run verify` (lint, typecheck y pruebas).

## Roles

| Rol | Ve | Puede |
| --- | --- | --- |
| `medico` | solo sus propios consentimientos | crear, rotar enlace, revocar, descargar |
| `admin_clinica` | toda la clínica | lo mismo, sobre cualquier registro |
| `auditor` | toda la clínica | solo lectura y descarga |

Todo acceso a un PDF o una fotografía queda en `audit_log`, con quién, cuándo y desde qué IP.

## Flujo de prueba

1. Entra como médico, ve a **Plantillas** y redacta un texto de al menos 40 caracteres.
2. En **Nuevo consentimiento**, genera un enlace. **Cópialo en ese momento**: no se guarda en la base de datos.
3. Abre el enlace en otro navegador. Marca las dos casillas (consentimiento del procedimiento y autorización de tratamiento de datos), firma dibujando o escribiendo tu nombre, adjunta una foto si quieres y envía.
4. Descarga la copia del paciente desde la pantalla de confirmación. Comprueba que el botón deja de funcionar pasados `PATIENT_COPY_MINUTES`.
5. Verifica que el enlace ya no permite un segundo envío, y prueba dos envíos simultáneos.
6. En el panel, busca por cédula con y sin puntos (`1.020.304-5` y `10203045` encuentran lo mismo).
7. Abre el registro: revisa el resumen SHA-256, descarga el PDF y mira cómo crece el registro de auditoría.
8. Registra una revocatoria con un motivo y descarga la constancia. El PDF original sigue disponible.
9. Entra con otro médico y confirma que no ve ni puede descargar el registro anterior.
10. Corta el acceso al bucket en un entorno de pruebas: el envío debe fallar y permitir reintentar sin dejar el consentimiento bloqueado.

## Cómo se guardan los datos

- `doctors`: contraseñas con scrypt (N=32768) y salt aleatorio, más el rol. Los hash del formato anterior se siguen aceptando y se regeneran solos en el siguiente inicio de sesión.
- `sessions`: cada sesión es una fila revocable. Cerrar sesión la invalida en el servidor, no solo borra la cookie. Cookie `__Host-` en producción, ocho horas por defecto.
- `templates`: biblioteca compartida por la clínica. No contiene datos de pacientes.
- `consents`: hash con clave del enlace, caducidad, estado (`PENDING`, `SUBMITTED`, `REVOKED`), datos enviados, IP y agente del envío, versión del aviso de privacidad aceptado, resúmenes SHA-256 del PDF y de la foto, fecha límite de conservación y rutas de archivo. **El enlace en claro no se guarda.**
- `audit_log`: creación, envío, descargas, rotación de enlace, revocatoria, inicios de sesión y fallos de autenticación.
- `rate_limits`: ventanas de intentos por IP y por usuario.
- Storage: PDF y foto en bucket privado, con rutas que incluyen un identificador aleatorio.

Claves: de `AUTH_SECRET` se derivan tres claves independientes con HKDF (sesión, copia del paciente, búsqueda de enlaces) en lugar de reutilizar una sola.

Concurrencia: el PDF se genera y se sube **fuera** de la transacción; la transacción solo bloquea la fila para confirmar el estado y escribir. Si algo falla, los archivos subidos se borran y el paciente puede reintentar.

Integridad: al firmar se guarda el SHA-256 del PDF. Al descargarlo se recalcula; si no coincide, la descarga se bloquea y queda un evento `consent.pdf_integrity_mismatch` en la auditoría.

`src/lib/storage.ts` define el contrato `PrivateFileStore`. Para migrar a infraestructura propia, conserva PostgreSQL, ejecuta las migraciones, traslada registros y archivos, e implementa ese contrato contra tu almacenamiento privado.

## Despliegue

- La aplicación confía en `X-Forwarded-For` y `X-Forwarded-Proto` para la IP y el protocolo. Asegúrate de que el proxy **sobrescriba** esas cabeceras. Con `APP_URL` fijada, la comprobación CSRF no depende de cabeceras proponibles por el cliente.
- Cabeceras de seguridad (CSP, `frame-ancestors`, `Referrer-Policy: no-referrer`, HSTS en producción) se aplican a toda la aplicación desde `next.config.ts`. La CSP todavía admite scripts y estilos en línea, que es lo que inyecta Next; endurecerla con un nonce por petición desde middleware es el siguiente paso.
- El contenedor corre como usuario `node` y no escribe PDF en su sistema de archivos.

## Límites conocidos

- El PDF refleja los datos y la firma suministrados. **Una copia descargada puede modificarse fuera de la aplicación**; lo que la clínica puede demostrar es que su copia coincide con el SHA-256 registrado al firmar. Para una presunción legal más fuerte hace falta firma digital certificada o estampado cronológico de una entidad acreditada.
- La firma dibujada o escrita y la fotografía no verifican identidad por sí solas. Quien tenga el enlace puede diligenciar el formulario.
- No hay verificación de edad, capacidad ni prueba de representación legal.
- No hay copia de seguridad ni restauración integradas: son responsabilidad de la infraestructura.

## Estructura principal

- `src/app/dashboard`: panel, buscador y detalle con auditoría.
- `src/app/c/[token]`: formulario público.
- `src/app/api`: acceso, plantillas, enlaces, envío, revocatoria y descargas protegidas.
- `src/lib/crypto.ts`: derivación de claves, hashes y contraseñas (sin dependencias de Next, cubierto por pruebas).
- `src/lib/security.ts`: sesiones, roles, CSRF y tokens de copia.
- `src/lib/audit.ts`, `src/lib/rate-limit.ts`, `src/lib/clinic.ts`.
- `db/*.sql`, `scripts/migrate.mjs`: esquema y migraciones.
- `tests/`: pruebas de las funciones puras (`npm test`).

- `npm run db:cleanup`: tarea diaria opcional que purga sesiones vencidas y ventanas de intentos. No toca `audit_log` ni `consents`.
