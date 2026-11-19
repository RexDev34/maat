---
name: maat-diseno-ux
description: Sistema de diseño y principios de UX de MAAT — tokens de diseño compartidos web/móvil, jerarquía visual, patrones de navegación, estados (vacío/carga/error), onboarding por tipo de negocio, accesibilidad y consistencia. Consulta esta skill SIEMPRE que vayas a construir o modificar UI, elegir componentes, definir estilos, o cuando dudes cómo debe verse o comportarse una pantalla. Objetivo: interfaz limpia, profesional, intuitiva y NO genérica, coherente entre plataformas.
---

# MAAT — Diseño y UX

Meta: una interfaz **limpia, profesional, moderna e intuitiva** para dueños de negocio que **no** son usuarios técnicos, coherente entre web y móvil, sin verse como plantilla genérica.

## Sistema de diseño (tokens compartidos)
- Definir **design tokens** en `packages/ui-tokens`: color, tipografía (escala), espaciado (escala 4/8), radios, sombras, breakpoints. Web y móvil consumen los mismos valores.
- Paleta: un color de marca primario + neutros bien escalados + colores semánticos (éxito/alerta/error/info). Buen contraste.
- Tipografía con jerarquía clara (display / título / cuerpo / etiqueta). No mezclar demasiadas familias.
- Componentes base consistentes: botones, inputs, selects, tablas/listas, tarjetas, modales, toasts, badges de estado (para órdenes: recibido/en proceso/listo/entregado).

## Principios de UX
1. **Claridad sobre densidad.** El dueño debe entender su negocio de un vistazo. Menos ruido, más señal.
2. **Rutas cortas a las acciones frecuentes.** Vender, agregar producto, crear orden: pocos toques.
3. **Retroalimentación inmediata.** Optimistic UI donde tenga sentido; toasts de confirmación; nunca dejar al usuario sin saber qué pasó.
4. **Cada pantalla cubre 3 estados:** vacío (con call-to-action útil), cargando (skeletons, no spinners eternos) y error (mensaje claro + reintentar).
5. **Móvil nativo.** Navegación por tabs/stack propia de cada plataforma; áreas táctiles ≥ 44px; gestos esperados.
6. **Consistencia.** Mismos patrones para acciones equivalentes en todo el producto.

## Navegación (referencia)
- **Admin (web):** navegación lateral con Dashboard, Inventario, POS, Órdenes, Clientes, Servicios, Chat, IA/Insights, Configuración.
- **Admin (móvil):** tabs para lo más usado (POS, Inventario, Órdenes, Chat) + más opciones en menú.
- **Cliente (móvil/web):** buscador → resultados → perfil del negocio → chat / ver estado de órdenes.

## Onboarding
- Al crear un negocio: pedir nombre, **elegir tipo de negocio (nicho)**, logo, ubicación y horarios.
- Elegir el nicho **pre-carga** categorías, atributos de producto y servicios sugeridos (desde `businessTypes`), para que el usuario arranque con contenido, no con pantallas vacías.
- Onboarding guiado y saltable; mostrar progreso.

## POS (UX específica)
- Layout tipo caja registradora: buscador/escáner arriba, carrito visible, total grande, botón de cobro prominente.
- Escaneo con foco automático; sonido/vibración de confirmación al agregar ítem.
- Indicador claro de modo **offline** y de sincronización pendiente.

## Accesibilidad
- Contraste AA como mínimo; no depender solo del color para transmitir estado (usar íconos/etiquetas).
- Soporte de teclado y lectores de pantalla en web; etiquetas accesibles en móvil.
- Tamaños de fuente escalables.

## Marca y tono
- Profesional y confiable, cercano sin ser infantil. Español neutro por defecto.
- Los textos viven en el sistema de i18n, nunca hardcodeados.

> Si existe una skill de diseño frontend del entorno del agente (p. ej. `frontend-design`), respétala para tokens y calidad visual; esta skill define las decisiones específicas de MAAT.
