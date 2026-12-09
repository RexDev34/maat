# Costos de MAAT (actualizado el 7 de diciembre de 2026, tras el despliegue)

Los tokens del chat de la app están **medidos** (36 conversaciones de prueba contra Vertex). El resto del consumo es supuesto: aún no hay tráfico real. Tipo de cambio: 19.79 MXN por USD.

## Comprobación de la IA en producción

| Prueba | Resultado |
| --- | --- |
| Web de producción, AI Logic con App Check, 3.5 Flash-Lite | 200 |
| Igual con 3.8 Flash | 200 (85 tokens de razonamiento para responder "ok") |
| Sin token de App Check | 401 (protegido) |
| Servidor, redactor del chat (36 casos) | 36 con IA, 0 con plantilla; 809 tokens de entrada y 46 de salida en promedio |
| Servidor, foto con búsqueda de Google | responde |

Sin comprobar: el flujo completo del chat en la web con una sesión iniciada.

Estado en producción: el redactor con IA del chat de la app (`assistantRedaction`) está **apagado**, así que el texto de la app se contesta con plantillas y no cuesta IA.

## Costo de la IA

| Concepto | USD |
| --- | --- |
| Respuesta del redactor en la app (medido) | 0.00036 |
| Respuesta del chat web con herramientas (supuesto: 5,000 / 300 tokens) | 0.00225 |
| Misma respuesta web con 3.8 Flash desde 2027 | 0.012 |
| Foto: tokens | 0.002 aprox. |
| Foto: búsqueda de Google, pasadas 5,000 al mes | 0.014 |

Una "consulta" del plan abre una conversación de 24 h con hasta **40 respuestas**. Su costo en MXN: app 6 respuestas 0.04; web 6 respuestas 0.27; app 40 respuestas 0.28; web 40 respuestas 1.78.

## Por plan: un negocio que gasta todo su cupo (MXN al mes)

| Plan | Precio | Consultas | Infraestructura | Stripe | IA app (6 resp.) | IA web (6 resp.) | IA web peor caso (40) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Free | 0 | 10 | 1.0 | 0 | 0.4 | 2.7 | 17.8 |
| Starter | 149 | 100 | 4.1 | 10.4 | 4.2 | 26.7 | 178 |
| Pro | 349 | 500 | 16.7 | 20.4 | 21 | 134 | 891 |
| Enterprise | 899 | 2,000 | 69.6 | 47.8 | 85 | 534 | 3,562 |

## Lo que queda por negocio (MXN al mes)

| Plan | Con chat de app | Con chat web | Web, peor caso | Costo por usuario incluido (web) |
| --- | --- | --- | --- | --- |
| Free | -1 | -4 | -19 | 3.7 |
| Starter | +130 | +108 | **-44** | 13.7 |
| Pro | +291 | +178 | **-579** | 17.1 |
| Enterprise | +697 | +247 | **-2,781** | 26.1 |

El complemento de 200 consultas ($49) cuesta MXN 8.5 en la app y 53 en la web: **en la web se vende a pérdida**.

## Costo total según cantidad de negocios de un mismo plan (MXN al mes, chat web)

| Negocios | Free | Starter (ingreso / costo) | Pro | Enterprise |
| --- | --- | --- | --- | --- |
| 10 | 37 | 1,490 / 412 | 3,490 / 1,708 | 8,990 / 6,518 |
| 100 | 370 | 14,900 / 4,120 | 34,900 / 17,080 | 89,900 / 65,180 |
| 1,000 | 3,700 | 149,000 / 41,200 | 349,000 / 170,800 | 899,000 / 651,800 |

## Mezcla 70% Free, 18% Starter, 10% Pro, 2% Enterprise, usando la mitad del cupo

| Negocios | Ingreso | Costo con chat de app | Costo con chat web |
| --- | --- | --- | --- |
| 10 | 797 | 118 | 247 |
| 100 | 7,970 | 1,180 | 2,470 |
| 1,000 | 79,700 | 11,800 | 24,700 |
| 10,000 | 797,000 | 118,000 | 247,000 |

Con pocos negocios el costo real es menor, porque las cuotas gratuitas de Firebase cubren casi toda la infraestructura (estas tablas no las descuentan).

## reCAPTCHA (App Check)

Desde el 2026-12-08 la web ya no usa tokens de un solo uso: App Check reutiliza el token durante su vigencia (alrededor de una evaluación de reCAPTCHA por hora de sesión), así que reCAPTCHA no crece con cada llamada de IA. Según fuentes de terceros: 10,000 evaluaciones gratis al mes, USD 8 de 10,001 a 100,000 y USD 1 por cada 1,000 después. No está en las tablas. Si algún día se activa la protección contra reutilización en la consola, hay que volver a poner `useLimitedUseAppCheckTokens`.

## Supuestos de infraestructura por negocio

| | Free | Starter | Pro | Enterprise |
| --- | --- | --- | --- | --- |
| Lecturas Firestore al día | 300 | 1,200 | 3,500 | 10,000 |
| Invocaciones de Functions al mes | 600 | 2,500 | 7,000 | 20,000 |
| Almacenamiento (GB) | 0.05 | 0.3 | 2 | 10 |
| Tráfico web (GiB al mes) | 0.1 | 0.3 | 0.6 | 1.5 |

Escrituras = 12% de las lecturas. No incluye ISR, IVA, dominio, correo, soporte, sueldos ni publicidad.

## Precios usados

Gemini 3.5 Flash-Lite USD 0.30 / 2.50 por millón; 3.8 Flash 0.75 / 3.75 hasta el 31-dic-2026 y 1.50 / 7.50 después. Firestore `nam5` 0.06 por 100 mil lecturas, 0.18 por 100 mil escrituras, 0.18 por GiB-mes. Cloud Run 0.000024 por vCPU-s. App Hosting 0.15 a 0.20 por GiB. Storage 0.026 por GB-mes y 0.12 por GB descargado. Stripe México 3.6% + MXN 3 más 0.7% de Billing, sin IVA.

## Riesgos

1. Hecho el 2026-12-08: AI Logic quedó en 10 solicitudes por minuto por usuario (antes 100) y el presupuesto mensual del proyecto en $300 MXN, con avisos al 50, 90 y 100 %. El presupuesto solo avisa; no detiene el gasto.
2. El cupo se revisa en el navegador antes de llamar a Gemini; un cliente modificado puede saltarlo.
3. El chat público de la tienda pide iniciar sesión y contesta desde el servidor con el motor de la app (plantillas: sin costo de IA mientras `assistantRedaction` esté apagado). Cada cliente tiene un tope de 40 mensajes y 2 consultas de IA al día por negocio. Pendiente: un cliente con conocimientos técnicos todavía puede llamar `commitAIReply` en su propia conversación.
