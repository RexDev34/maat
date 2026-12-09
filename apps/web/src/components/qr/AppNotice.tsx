import Link from 'next/link';

/**
 * Pagina minima para quien escanea un QR de MAAT con la camara normal del telefono, sin la app.
 * No muestra ningun dato del ticket, del cliente ni del negocio.
 */
export function AppNotice({ title, message }: { title: string; message: string }) {
  return (
    <main className="min-h-screen flex items-center justify-center bg-[#080B10] text-white px-6">
      <div className="max-w-sm text-center space-y-4">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-[#1ABE91]/15 border border-[#1ABE91]/30 flex items-center justify-center text-2xl font-bold text-[#1ABE91]">
          M
        </div>
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="text-sm text-white/60">{message}</p>
        <Link href="/" className="inline-block text-sm text-[#1ABE91] hover:underline">
          Conoce MAAT
        </Link>
      </div>
    </main>
  );
}
