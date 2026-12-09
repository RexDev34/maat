import type { Metadata } from 'next';
import { AppNotice } from '@/components/qr/AppNotice';

export const metadata: Metadata = {
  title: 'Ticket MAAT',
  robots: { index: false, follow: false },
};

// El ticket se consulta dentro de la app MAAT. Esta pagina no lee ni muestra ningun dato.
export default function TicketQrPage() {
  return (
    <AppNotice
      title="Abre este ticket en la app MAAT"
      message="Escanea el código del ticket desde la app MAAT para consultar tu compra. Si no tienes la app, pide ayuda en el negocio."
    />
  );
}
