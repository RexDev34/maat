# Encargo para Agy: devolverle a MAAT el acceso a Gemini (web y servidor)

## Contexto

MAAT usa Gemini en dos lugares:

- **Web (`apps/web`)**: asistente y copiloto del dueño, a través de **Firebase AI Logic** (`firebase/ai`). Así no hay llave de API en el código.
- **Cloud Functions (`functions/`)**: análisis de fotos y el nuevo redactor del asistente (rama `feature/asistente-natural`). Llaman a Gemini por **Vertex AI** con la cuenta de servicio del proyecto, también sin llave.

Proyecto de Firebase/GCP: `maat-business-platform` (número 653362404756). App web registrada: `1:653362404756:web:efaef73d3df618bbd70381`.

## Diagnóstico (revisado el 2026-12-07, solo lectura)

En los últimos 60 días **ninguna llamada a Gemini tuvo éxito** en producción.

| Servicio | Quién lo usa | Resultado |
|---|---|---|
| `firebasevertexai.googleapis.com` (AI Logic) | web | ~25 llamadas, todas **401**, del 20 al 29 de noviembre |
| `aiplatform.googleapis.com` (Vertex AI) | Cloud Functions | 0 exitosas; con una sesión de dueño, todo modelo Gemini da **404** |

Causas encontradas:

1. **App Check está en ENFORCED para Firebase AI Logic** (aparece como servicio `firebaseml.googleapis.com`), pero la web no envía tokens de App Check:
   - `initAppCheck()` existe en `apps/web/src/lib/firebase.ts`, pero **nadie la llama**.
   - `apps/web/apphosting.yaml` no define `NEXT_PUBLIC_FIREBASE_APP_CHECK_KEY`.
   - La app web **no tiene proveedor reCAPTCHA registrado** en App Check.
   - El resultado es un 401 en cada llamada de la web.
2. **El backend que usa la web está deshabilitado.**
   - `apps/web/src/lib/ai-logic.ts` usa `GoogleAIBackend` (Gemini Developer API) cuando `NEXT_PUBLIC_FIREBASE_AI_BACKEND` no está definida, y en producción no lo está.
   - `generativelanguage.googleapis.com` está **DISABLED** en el proyecto.
3. **Vertex AI no deja usar ningún modelo Gemini.**
   - Responde 404 ("not found or your project does not have access to it") para `gemini-2.5-flash-lite`, `gemini-2.5-flash`, `gemini-3.1-flash-lite` y `gemini-3.5-flash-lite`, tanto en `us-central1` como en `global`.
   - La API está habilitada, la facturación está activa, la cuenta tiene `aiplatform.endpoints.predict` y no hay políticas de organización.
   - Lo más probable es que falte habilitar Gemini o aceptar sus términos en Model Garden.

## Qué tienes que hacer

### A. Consola (Firebase / Google Cloud), proyecto `maat-business-platform`

1. **Firebase AI Logic**: en Firebase Console › AI Logic, pulsa "Comenzar" con **Gemini Developer API**.
   - Eso habilita `generativelanguage.googleapis.com`.
   - Firebase guarda su llave del lado del servidor. No la copies a ningún archivo.
2. **App Check para la web**:
   - Registra la app web `1:653362404756:web:efaef73d3df618bbd70381` con **reCAPTCHA Enterprise**, o v3 si Enterprise no está disponible.
   - Agrega a los dominios permitidos el dominio de producción de App Hosting y `localhost`.
   - Anota la **clave de sitio**, que es pública.
   - **No** pases AI Logic a "Unenforced". La exigencia de App Check se queda como está.
3. **Vertex AI**:
   - En Google Cloud Console › Vertex AI › Model Garden, abre **Gemini 2.5 Flash-Lite** y habilítalo o acepta sus términos. Haz lo mismo con Gemini 2.5 Flash, que es el que usa el análisis de fotos.
   - Si te dice que el modelo está retirado para el proyecto, anota qué modelo Flash-Lite ofrece como reemplazo y **no cambies el código del servidor**. Repórtalo.
4. **Token de depuración** de App Check para desarrollo local: crea uno en App Check › Apps › Administrar tokens de depuración. Guárdalo solo en `.env.local`, que no se sube.

### B. Código (solo web): ya está preparado, solo falta la clave

Claude ya dejó el código listo en la rama `fix/ai-logic-app-check` (commit `fe281d5`, creada desde `feature/planes-entitlements`). Está en el worktree `/Users/victorcabrera/Desktop/Maat Platform/.claude/worktrees/ai-logic-app-check`.

> **Ojo:** la copia principal (`/Users/victorcabrera/Desktop/Maat Platform`) tiene cambios sin guardar del dueño. No los toques; trabaja en ese worktree.

Qué hace el código:

- `apps/web/src/lib/firebase.ts` llama a `initAppCheck()` al cargar, antes de cualquier `getAI`.
- Usa **reCAPTCHA Enterprise** por defecto, o v3 si `NEXT_PUBLIC_FIREBASE_APP_CHECK_PROVIDER="v3"`.
- Con `NEXT_PUBLIC_FIREBASE_APP_CHECK_DEBUG_TOKEN` usa el token de depuración, solo en desarrollo.
- No hace nada con emuladores o si no hay clave de sitio, así que se puede desplegar sin riesgo.

Lo que te toca:

1. En `apps/web/apphosting.yaml`, descomenta el bloque final y pon la clave de sitio en `NEXT_PUBLIC_FIREBASE_APP_CHECK_KEY`. Ajusta `NEXT_PUBLIC_FIREBASE_APP_CHECK_PROVIDER` a `"v3"` si registraste reCAPTCHA v3.
2. Para probar en local, en `apps/web/.env.local` (no se sube) pon:
   - `NEXT_PUBLIC_FIREBASE_APP_CHECK_KEY`
   - `NEXT_PUBLIC_FIREBASE_APP_CHECK_DEBUG_TOKEN`
   - `NEXT_PUBLIC_USE_FIREBASE_EMULATOR` distinto de `"true"`, porque con emuladores App Check se apaga.
3. Comprueba que compila: `npx tsc --noEmit` en `apps/web` debe dar 0 errores.
4. Haz commit en la misma rama. No hagas push.

También en la rama (commit `881e590`): `firebase` subió de 11.10 a **12.19** y AI Logic ya pide **tokens de un solo uso** (`useLimitedUseAppCheckTokens: true`). `tsc`, `next build` y las pruebas de reglas (52/52) pasan, pero **nadie ha probado la web en el navegador con la versión nueva**: en la verificación local revisa también iniciar sesión, ver el catálogo, subir una imagen y recibir el chat.

**Replay protection (consola, después de desplegar la web):** en Firebase Console › Security › App Check › APIs › Firebase AI Logic, déjala primero en **Monitoring only**. Pasa a **Enforced** solo cuando la métrica "Unverified: Reused token" y las demás sin verificar estén en cero, y confirma antes que la app móvil no use AI Logic sin tokens de un solo uso. Cada llamada de IA genera un token nuevo, o sea una evaluación de reCAPTCHA: revisa el precio y la cuota gratis del proveedor y repórtalo al dueño.

### C. Verificación (obligatoria antes de dar por terminado)

1. **En local**, con el token de depuración: abre el chat público de un negocio de prueba y confirma que Gemini contesta. En la consola del navegador no debe aparecer 401.
2. **Servidor**, después del paso A.3: desde el worktree `.claude/worktrees/asistente-natural` (rama `feature/asistente-natural`) corre:
   ```bash
   pnpm --filter functions build && node functions/scripts/golden-run.mjs
   ```
   - El script usa la sesión de gcloud (Vertex).
   - Es correcto si la mayoría de los casos salen `ai` y no `template (model_error)`.
   - Deja el `functions/test/fixtures/golden-output.md` generado para que el dueño lo revise. **No lo subas a git.**
3. **Producción** (solo después de que el dueño apruebe el despliegue de la web): en Cloud Console › APIs › Firebase AI Logic API › Métricas, las llamadas deben salir 200 y no 401.

## Reglas

- **No pongas llaves de API en el código, en `apphosting.yaml` ni en git.** La única clave que va en un archivo es la clave de sitio de reCAPTCHA, que es pública.
- **No desactives App Check** ni bajes otras protecciones.
- **No despliegues a producción, no hagas push ni merge sin el OK del dueño.** Deja la rama lista y explica qué falta.
- **No toques Cloud Functions ni la rama `feature/asistente-natural`**, salvo para correr el script de verificación.

## Qué reportar al terminar

1. Qué hiciste en la consola, paso por paso, y qué no se pudo hacer y por qué.
2. La clave de sitio usada (es pública) y el tipo de reCAPTCHA.
3. Si Vertex ya responde y con qué modelo. Si un modelo está retirado, cuál propone Google como reemplazo.
4. Commit con la clave en `fix/ai-logic-app-check` y resultado de `tsc`.
5. El resumen del golden run: cuántos casos `ai` y cuántos `template`, y tokens de entrada y salida.
