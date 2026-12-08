# Estimación de costos de MAAT (7 de diciembre de 2026)

Estimación, no factura. Los precios vienen de las páginas oficiales o de búsquedas web; el consumo por negocio es un supuesto, porque todavía no hay tráfico real medido. Tipo de cambio: 19.79 MXN por USD.

## Precios usados

| Concepto | Precio | Sin costo |
| --- | --- | --- |
| Gemini 2.5 Flash-Lite (predeterminado) | USD 0.10 entrada / 0.40 salida por millón de tokens | nivel gratuito limitado |
| Gemini 3.5 Flash-Lite (respaldo e imágenes) | 0.30 / 2.50 | nivel gratuito limitado |
| Gemini 3.8 Flash | 0.75 / 3.75 hasta el 31-dic-2026; 1.50 / 7.50 desde 2027 | nivel gratuito limitado |
| Búsqueda de Google (cotizar fotos) | USD 14 por 1,000 | 5,000 al mes |
| Firebase AI Logic | 0 (se paga solo Gemini) | |
| Firestore `nam5` | lecturas 0.06 y escrituras 0.18 por 100 mil; 0.18 por GiB-mes | 50 mil lecturas y 20 mil escrituras al día, 1 GiB |
| Cloud Run (Functions y App Hosting) | 0.000024 por vCPU-s, 0.0000025 por GiB-s, 0.40 por millón de solicitudes | 180 mil vCPU-s, 360 mil GiB-s, 2 millones |
| Tráfico de App Hosting | 0.15 a 0.20 por GiB | 10 GiB al mes |
| Storage | aprox. 0.026 por GB-mes, 0.12 por GB descargado | 5 GB, 100 GB al mes |
| Authentication, FCM, App Check | 0 | Auth hasta 50 mil usuarios al mes |
| Stripe México | 3.6% + MXN 3, más 0.7% de Billing (sin IVA) | |

## Supuestos por negocio

Mezcla de planes: 70% Free, 18% Starter, 10% Pro, 2% Enterprise.

| | Free | Starter | Pro | Enterprise |
| --- | --- | --- | --- | --- |
| Lecturas Firestore al día | 300 | 1,200 | 3,500 | 10,000 |
| Invocaciones de Functions al mes | 600 | 2,500 | 7,000 | 20,000 |
| Almacenamiento (GB) | 0.05 | 0.3 | 2 | 10 |
| Tráfico web (GiB al mes) | 0.1 | 0.3 | 0.6 | 1.5 |

Escrituras = 12% de las lecturas. Consulta de IA = 5,000 tokens de entrada y 300 de salida. Uso normal de IA = 50% del cupo. Costo fijo (builds, imágenes de contenedor, secretos) = USD 2 al mes.

## Costo mensual (USD), uso normal con 2.5 Flash-Lite

"Negocios" son cuentas registradas, no personas.

| Negocios | IA | Firestore | Run | Tráfico | Storage | Total USD | Total MXN | Uso intenso* MXN |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 10 | 0.36 | 0 | 0 | 0 | 0 | 2.4 | 47 | 54 |
| 100 | 3.6 | 1.1 | 0 | 2.1 | 1.1 | 10 | 195 | 633 |
| 1,000 | 36 | 26 | 30 | 37 | 118 | 249 | 4,922 | 9,707 |
| 10,000 | 357 | 281 | 357 | 383 | 1,289 | 2,668 | 52,800 | 100,656 |

*Uso intenso: tres veces el tráfico y 100% del cupo de IA. El total incluye el costo fijo.

## Ingresos contra costos (MXN al mes)

| Negocios | Ingreso sin IVA | Comisiones Stripe | Infraestructura | Queda |
| --- | --- | --- | --- | --- |
| 10 | 797 | 49 | 47 | 702 |
| 100 | 7,970 | 488 | 195 | 7,287 |
| 1,000 | 79,700 | 4,875 | 4,922 | 69,903 |
| 10,000 | 797,000 | 48,754 | 52,800 | 695,446 |

Supone cobro mensual (el anual baja el ingreso cerca de 20%). No incluye ISR, dominio, correo, soporte, sueldos ni publicidad.

## IA según el modelo (USD al mes, 100% del cupo)

| Negocios | 2.5 Flash-Lite | 3.5 Flash-Lite | 3.8 Flash (2027) |
| --- | --- | --- | --- |
| 100 | 7 | 26 | 138 |
| 1,000 | 71 | 259 | 1,380 |
| 10,000 | 713 | 2,588 | 13,800 |

Cupo completo de un negocio con 2.5 Flash-Lite: Free MXN 0.12, Starter 1.23, Pro 6.13, Enterprise 24.54.

Fotos: pasadas 5,000 búsquedas al mes, cada 1,000 adicionales cuestan USD 14. Con 10,000 negocios y 10% de consultas con foto serían unos USD 735 extra al mes (no está en las tablas).

## Riesgos que pueden disparar la cuenta

1. AI Logic permite 100 solicitudes por minuto por usuario de forma predeterminada. Una sola cuenta abusiva podría gastar unos USD 2,700 al mes. Con 10 por minuto, unos USD 270.
2. El cupo por plan se revisa en el navegador antes de llamar a Gemini y se descuenta en el servidor. Un cliente modificado puede saltarse la revisión; lo frenan App Check, el límite por usuario y el tope de gasto.
3. El chat móvil carga hasta 200 productos por mensaje cuando la caché (60 s) está fría.
