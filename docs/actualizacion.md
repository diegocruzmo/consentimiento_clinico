# Actualización desde la versión anterior

Ejecuta `npm run db:migrate`. La migración `002_hardening.sql` es aditiva salvo en un punto y puede aplicarse sobre una base existente.

## Cambios que rompen compatibilidad

1. **Se elimina `consents.token_ciphertext`.** La base ya no guarda enlaces en claro ni reversibles. Los enlaces pendientes que los médicos hubieran copiado antes **siguen funcionando**, pero ya no se pueden volver a copiar desde el detalle. Para recuperar uno se usa «Generar enlace nuevo», que invalida el anterior.
2. **Cambia el esquema de hash del enlace.** Ahora es un hash con clave derivada de `AUTH_SECRET`. Los enlaces anteriores se siguen resolviendo porque la aplicación consulta los dos esquemas; los nuevos usan solo el actual. Si rotas `AUTH_SECRET`, los enlaces pendientes creados con el secreto anterior dejan de resolverse.
3. **Cambia la cookie de sesión** (`doctor_session` → `clara_session` / `__Host-clara_session`). Todos los médicos tendrán que volver a iniciar sesión.
4. **El formulario público exige una segunda casilla**: la autorización de tratamiento de datos, separada del consentimiento del procedimiento. Los envíos que no la marquen se rechazan.
5. **El rol por defecto es `medico`**, y un médico solo ve sus propios registros. Si la clínica necesita que alguien vea todo, asígnale `admin_clinica` o `auditor`:
   ```sql
   UPDATE doctors SET role = 'admin_clinica' WHERE username = 'nombre.usuario';
   ```
   Revisa esto antes de desplegar: de lo contrario, el personal administrativo perderá acceso a registros que antes veía.
6. **Las contraseñas usan parámetros scrypt más altos.** Los hash antiguos se validan igual y se regeneran automáticamente en el siguiente inicio de sesión correcto; no hay que recrear usuarios.

## Datos históricos

Los consentimientos ya enviados no tienen `pdf_sha256`. La verificación de integridad se omite para ellos (no se bloquea la descarga) y queda registrada como descarga normal. Si quieres sellar los históricos, calcula el resumen de cada archivo y complétalo:

```sql
UPDATE consents SET pdf_sha256 = $1 WHERE id = $2 AND pdf_sha256 IS NULL;
```

Tampoco tienen `retention_until`. Para completarlo con la regla de 15 años desde el envío:

```sql
UPDATE consents
   SET retention_until = submitted_at + interval '15 years'
 WHERE submitted_at IS NOT NULL AND retention_until IS NULL;
```

## Variables de entorno nuevas

`CLINIC_NAME`, `CLINIC_NIT`, `CLINIC_ADDRESS`, `CLINIC_PRIVACY_CONTACT`, `CLINIC_PRIVACY_URL`, `CLINIC_RETENTION_YEARS`, `DATA_POLICY_VERSION`, `SESSION_HOURS`, `PATIENT_COPY_MINUTES`, `DATABASE_POOL_MAX`.

Sin las `CLINIC_*`, la aplicación arranca, pero el aviso de privacidad que ve el paciente dice «Clínica (sin configurar)» y no identifica al responsable del tratamiento.
