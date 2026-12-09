import type { Metadata } from 'next';
import { AppNotice } from '@/components/qr/AppNotice';

export const metadata: Metadata = {
  title: 'Código de cliente MAAT',
  robots: { index: false, follow: false },
};

// El QR de cliente se escanea desde el sistema del negocio. Esta pagina no lee ni muestra ningun dato.
export default function ClientQrPage() {
  return (
    <AppNotice
      title="Este es un código de cliente MAAT"
      message="Muéstralo en el negocio para que te agreguen como cliente. Se escanea desde el sistema del negocio, no desde la cámara del teléfono."
    />
  );
}
