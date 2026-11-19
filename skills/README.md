# Skills locales de MAAT

Estas skills le dan a tu agente (agy) **contexto persistente** para construir MAAT sin perder el rumbo en builds largos. Cada carpeta tiene un `SKILL.md` con frontmatter (`name`, `description`) y el cuerpo con las instrucciones.

## Qué es cada skill
- **maat-contexto** — visión, glosario, roles, reglas de oro y anti-patrones. Punto de entrada; consúltala primero.
- **maat-arquitectura** — stack, monorepo, seguridad multi-tenant, offline, integraciones, costos.
- **maat-modelo-datos** — esquema de Firestore, atributos flexibles por nicho y Security Rules.
- **maat-modulos** — especificación funcional y criterios de aceptación de cada módulo.
- **maat-diseno-ux** — sistema de diseño, patrones de UI/UX y onboarding.
- **maat-ia** — chatbot con grounding + handoff, e IA de decisiones. Todo server-side.

## Cómo instalarlas
Depende de tu agente:

- **Claude Code / agentes compatibles con Agent Skills:** copia cada carpeta a la carpeta de skills del proyecto (típicamente `.claude/skills/<nombre>/SKILL.md`) o a la global (`~/.claude/skills/`). El agente cargará cada skill por su `description` cuando sea relevante.
- **Cursor / Windsurf / otros:** pega el contenido relevante como reglas del proyecto (`.cursorrules`, reglas de workspace, o documentos de contexto) o adjúntalos al inicio de la sesión.
- **Cualquier agente:** como mínimo, pega `PROMPT_MAESTRO_MAAT.md` como brief inicial y ten estas skills a mano para pegarlas cuando el agente entre a cada área (arquitectura, datos, módulos, etc.).

## Orden sugerido de uso
1. Pega `PROMPT_MAESTRO_MAAT.md` como primer mensaje (define el alcance).
2. Indícale al agente que lea `maat-contexto` y `maat-arquitectura` antes de escribir código.
3. Pídele el **plan de la Fase 0** y valídalo.
4. Avanza fase por fase; en cada módulo, apóyate en `maat-modulos`, `maat-modelo-datos`, `maat-diseno-ux` y `maat-ia` según toque.

## Nota
El **prompt** es la fuente de verdad del **alcance y las fases**. Las **skills** son la fuente de verdad de las **convenciones técnicas**. Si algo se contradice, gana el prompt para alcance y la skill correspondiente para el detalle técnico; ante duda real, que el agente pregunte y anote la decisión en `docs/DECISIONS.md`.
