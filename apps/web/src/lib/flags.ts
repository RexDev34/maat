/**
 * Feature flags de la web. `clientQrEnabled` (QR de cliente, escaneo en CRM/POS y QR de ticket)
 * esta APAGADO por defecto. Se enciende con NEXT_PUBLIC_CLIENT_QR_ENABLED=true (se lee al compilar).
 * Con el flag apagado la web se ve y funciona como antes y el ticket se imprime como hoy.
 */
export const CLIENT_QR_ENABLED = process.env.NEXT_PUBLIC_CLIENT_QR_ENABLED === 'true';
