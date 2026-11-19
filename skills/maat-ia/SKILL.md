---
name: maat-ia
description: Capa de inteligencia artificial de MAAT — chatbot que responde sobre inventario y datos del negocio con handoff a humano, e IA de decisiones (reabasto, tendencias, crecimiento) agnóstica al nicho. Consulta esta skill SIEMPRE que implementes, modifiques o depures el chatbot, las Cloud Functions de IA, el prompting, la construcción de contexto, o los insights de negocio. Regla dura: TODA llamada a modelos de IA es server-side (Cloud Functions); nunca claves ni prompts sensibles en el cliente.
---

# MAAT — Capa de IA

Dos capacidades, ambas ejecutadas **solo en Cloud Functions** (`functions/src/ai`): el **chatbot** y la **IA de decisiones**. El cliente nunca tiene la API key ni llama al modelo directamente.

## Regla de oro
- Web/móvil llaman a una **Function** (callable/https) → la Function construye el contexto con datos de Firestore → llama al modelo → devuelve la respuesta. La key vive en secretos de Functions.

## Chatbot (Usuario ↔ Negocio)

### Objetivo
Responder de forma natural y precisa sobre: disponibilidad/stock/precio/variantes de productos, y datos del negocio (horarios, ubicación, nombre, teléfonos). Escalar a humano cuando no pueda.

### Flujo (grounding sobre datos reales)
1. Recibir el mensaje del usuario + `businessId` + historial del hilo.
2. **Recuperar contexto real** antes de responder: buscar en `products` del negocio (por nombre/atributos/pieza/modelo) los ítems relevantes con su `stock`, `price`, `attributes`; leer `chatbotConfig`, `hours`, `location`, `contact`.
3. Pasar al modelo **solo datos verificados** como contexto y pedir que responda **basándose únicamente en ese contexto**. Si no hay stock o no se maneja el producto, debe decirlo con claridad y ofrecer alternativas o handoff.
4. Registrar el mensaje del usuario y la respuesta en `conversations/{id}/messages`.

### Anti-alucinación (crítico)
- El modelo **no inventa** precios, existencias ni variantes: solo usa lo recuperado de Firestore.
- Si la consulta es ambigua (varios modelos/calidades), preguntar para desambiguar o listar las opciones reales encontradas.
- Ejemplo de respuesta esperada: *"Sí, contamos con display para Samsung A55 5G (A556U) en calidad Incell y OLED con marco, en $590. ¿Cuál te interesa?"*
- Si no encuentra el producto: *"Por ahora no lo tengo en existencia. ¿Quieres que te avise cuando llegue o prefieres que te atienda alguien del equipo?"* → ofrecer **handoff**.

### Handoff a humano
- Marcar `conversation.status = 'handoff'` y notificar al staff (push).
- El staff responde en el mismo hilo con `role: 'staff'`; el bot se silencia hasta que se cierre o se reactive.
- Disparar handoff cuando: el usuario lo pide, el bot no encuentra datos suficientes, o detecta intención fuera de su alcance (negociación, reclamos, temas sensibles).

### Configuración por negocio
- Tono y saludo (`chatbotConfig.greeting`, `tone`), info extra, y `enabled`. El prompt del sistema se arma con estos valores + los datos del negocio; **el chatbot nunca está cableado a un giro concreto**: lee la config y el inventario del negocio.

## IA de decisiones (Admin)

### Objetivo
Recomendaciones accionables para crecer, **independientes del nicho**.

### Insights a producir
- **Reabasto:** productos muy vendidos con stock bajo o agotándose → sugerir reorden y cantidad estimada según ritmo de venta.
- **Tendencias:** qué sube/baja en ventas por periodo.
- **Baja rotación / capital detenido:** productos que casi no se mueven.
- **Precio:** señales de margen bajo o de oportunidad.
- **Resumen accionable:** un bloque breve en el dashboard con las 3-5 acciones más importantes.

### Cómo computarlo
- Alimentarse de agregados (`stats`) y de `sales`/`products` con consultas acotadas; **no** barrer toda la base en cada corrida.
- Preferir cálculos determinísticos (ritmo de venta, cobertura de stock) y usar el modelo para **redactar/explicar** y priorizar, no para inventar números.
- Poder correr **bajo demanda** y/o **programado** (Function scheduled), guardando el resultado para lectura barata desde el dashboard.
- Cada recomendación incluye su **porqué** (dato que la respalda) para que sea confiable.

## Costo y latencia
- Cachear/persistir respuestas de insights (no recalcular en cada visita).
- Limitar el tamaño del contexto enviado al modelo a lo relevante recuperado.
- Manejar timeouts y errores con degradación elegante (mostrar datos base aunque falle la parte redactada por IA).

## Seguridad
- Validar pertenencia al negocio en la Function antes de responder.
- No filtrar datos internos (costos, márgenes, clientes) en respuestas del chatbot público: el chatbot solo expone lo público (precio de venta, stock, datos de contacto).
