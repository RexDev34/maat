import { Option } from '@/components/ui/CustomSelect';

export const INDUSTRY_OPTIONS: Option[] = [
  // Comida y Alimentos
  { value: 'restaurant', label: 'Restaurante / Bar / Cafetería', sublabel: 'Alimentos y Bebidas' },
  { value: 'fast_food', label: 'Comida Rápida / Food Truck', sublabel: 'Alimentos y Bebidas' },
  { value: 'bakery', label: 'Panadería / Pastelería / Repostería', sublabel: 'Alimentos y Bebidas' },
  { value: 'catering', label: 'Catering / Banquetes', sublabel: 'Alimentos y Bebidas' },

  // Belleza y Cuidado Personal
  { value: 'beauty_salon', label: 'Salón de Belleza / Peluquería', sublabel: 'Belleza y Cuidado' },
  { value: 'barbershop', label: 'Barbería', sublabel: 'Belleza y Cuidado' },
  { value: 'spa', label: 'Spa / Estética y Masajes', sublabel: 'Belleza y Cuidado' },
  { value: 'nails_lashes', label: 'Uñas, Pestañas y Cejas', sublabel: 'Belleza y Cuidado' },
  { value: 'skincare', label: 'Cuidado de la Piel / Cosmetología', sublabel: 'Belleza y Cuidado' },

  // Tecnología y Digital
  { value: 'software_saas', label: 'Software / SaaS / Apps', sublabel: 'Tecnología' },
  { value: 'ecommerce', label: 'E-commerce / Tienda Online', sublabel: 'Tecnología y Comercio' },
  { value: 'tech_repair', label: 'Reparación de Celulares y Cómputo', sublabel: 'Tecnología' },
  { value: 'digital_agency', label: 'Agencia de Marketing y Diseño', sublabel: 'Tecnología y Medios' },
  { value: 'telecom', label: 'Telecomunicaciones e Internet', sublabel: 'Tecnología' },

  // Comercio y Retail
  { value: 'fashion_retail', label: 'Tienda de Ropa / Boutique / Calzado', sublabel: 'Comercio Retail' },
  { value: 'groceries', label: 'Abarrotes / Minisúper / Conveniencia', sublabel: 'Comercio Retail' },
  { value: 'electronics', label: 'Electrónica / Accesorios / Gadgets', sublabel: 'Comercio Retail' },
  { value: 'hardware_store', label: 'Ferretería / Materiales / Tlapalería', sublabel: 'Comercio Retail' },
  { value: 'jewelry', label: 'Joyería y Relojería', sublabel: 'Comercio Retail' },

  // Salud y Bienestar
  { value: 'gym_fitness', label: 'Gimnasio / Fitness / Crossfit', sublabel: 'Salud y Deporte' },
  { value: 'dental_clinic', label: 'Clínica Dental / Odontología', sublabel: 'Salud' },
  { value: 'medical_clinic', label: 'Consultorio Médico / Consultas', sublabel: 'Salud' },
  { value: 'pharmacy', label: 'Farmacia y Droguería', sublabel: 'Salud' },
  { value: 'veterinary', label: 'Veterinaria y Pet Shop', sublabel: 'Mascotas' },

  // Servicios Especializados
  { value: 'automotive_repair', label: 'Taller Mecánico / Automotriz / Autolavado', sublabel: 'Servicios' },
  { value: 'consulting_accounting', label: 'Consultoría / Contabilidad / Finanzas', sublabel: 'Servicios Profesionales' },
  { value: 'legal_firm', label: 'Despacho Legal / Jurídico', sublabel: 'Servicios Profesionales' },
  { value: 'real_estate', label: 'Bienes Raíces / Inmobiliaria', sublabel: 'Servicios Inmobiliarios' },
  { value: 'education', label: 'Educación / Cursos / Capacitación', sublabel: 'Educación' },
  { value: 'photography', label: 'Fotografía y Producción Audiovisual', sublabel: 'Servicios Creativos' },
  { value: 'other', label: 'Otro tipo de negocio', sublabel: 'General' },
];

export const COUNTRY_OPTIONS: Option[] = [
  { value: 'Mexico', label: 'México', sublabel: '🇲🇽 América del Norte / LATAM' },
  { value: 'Colombia', label: 'Colombia', sublabel: '🇨🇴 América del Sur' },
  { value: 'Argentina', label: 'Argentina', sublabel: '🇦🇷 América del Sur' },
  { value: 'Chile', label: 'Chile', sublabel: '🇨🇱 América del Sur' },
  { value: 'Peru', label: 'Perú', sublabel: '🇵🇪 América del Sur' },
  { value: 'Ecuador', label: 'Ecuador', sublabel: '🇪🇨 América del Sur' },
  { value: 'Guatemala', label: 'Guatemala', sublabel: '🇬🇹 América Central' },
  { value: 'Costa Rica', label: 'Costa Rica', sublabel: '🇨🇷 América Central' },
  { value: 'Panama', label: 'Panamá', sublabel: '🇵🇦 América Central' },
  { value: 'Dominican Republic', label: 'República Dominicana', sublabel: '🇩🇴 El Caribe' },
  { value: 'Uruguay', label: 'Uruguay', sublabel: '🇺🇾 América del Sur' },
  { value: 'Paraguay', label: 'Paraguay', sublabel: '🇵🇾 América del Sur' },
  { value: 'Bolivia', label: 'Bolivia', sublabel: '🇧🇴 América del Sur' },
  { value: 'El Salvador', label: 'El Salvador', sublabel: '🇸🇻 América Central' },
  { value: 'Honduras', label: 'Honduras', sublabel: '🇭🇳 América Central' },
  { value: 'Nicaragua', label: 'Nicaragua', sublabel: '🇳🇮 América Central' },
  { value: 'Venezuela', label: 'Venezuela', sublabel: '🇻🇪 América del Sur' },
  { value: 'Brazil', label: 'Brasil', sublabel: '🇧🇷 América del Sur' },
  { value: 'Puerto Rico', label: 'Puerto Rico', sublabel: '🇵🇷 El Caribe' },
  { value: 'Spain', label: 'España', sublabel: '🇪🇸 Europa' },
  { value: 'United States', label: 'Estados Unidos', sublabel: '🇺🇸 América del Norte' },
];

export const CURRENCY_OPTIONS: Option[] = [
  { value: 'MXN', label: 'MXN ($)', sublabel: 'Peso Mexicano' },
  { value: 'USD', label: 'USD ($)', sublabel: 'Dólar Estadounidense' },
  { value: 'EUR', label: 'EUR (€)', sublabel: 'Euro' },
  { value: 'COP', label: 'COP ($)', sublabel: 'Peso Colombiano' },
  { value: 'ARS', label: 'ARS ($)', sublabel: 'Peso Argentino' },
  { value: 'CLP', label: 'CLP ($)', sublabel: 'Peso Chileno' },
  { value: 'PEN', label: 'PEN (S/)', sublabel: 'Sol Peruano' },
  { value: 'BRL', label: 'BRL (R$)', sublabel: 'Real Brasileño' },
  { value: 'GTQ', label: 'GTQ (Q)', sublabel: 'Quetzal Guatemalteco' },
  { value: 'CRC', label: 'CRC (₡)', sublabel: 'Colón Costarricense' },
  { value: 'DOP', label: 'DOP ($)', sublabel: 'Peso Dominicano' },
];

export const TIMEZONE_OPTIONS: Option[] = [
  { value: 'America/Mexico_City', label: 'Ciudad de México (CST)', sublabel: 'UTC-6' },
  { value: 'America/Bogota', label: 'Bogotá / Lima / Quito (COT)', sublabel: 'UTC-5' },
  { value: 'America/Argentina/Buenos_Aires', label: 'Buenos Aires (ART)', sublabel: 'UTC-3' },
  { value: 'America/Santiago', label: 'Santiago de Chile (CLT)', sublabel: 'UTC-3 / UTC-4' },
  { value: 'America/Guatemala', label: 'Guatemala / Centroamérica', sublabel: 'UTC-6' },
  { value: 'America/Costa_Rica', label: 'Costa Rica', sublabel: 'UTC-6' },
  { value: 'America/Panama', label: 'Panamá', sublabel: 'UTC-5' },
  { value: 'America/Santo_Domingo', label: 'Santo Domingo (AST)', sublabel: 'UTC-4' },
  { value: 'America/Caracas', label: 'Caracas (VET)', sublabel: 'UTC-4' },
  { value: 'America/Sao_Paulo', label: 'São Paulo (BRT)', sublabel: 'UTC-3' },
  { value: 'America/New_York', label: 'Nueva York (EST)', sublabel: 'UTC-5' },
  { value: 'America/Los_Angeles', label: 'Los Ángeles (PST)', sublabel: 'UTC-8' },
  { value: 'Europe/Madrid', label: 'Madrid (CET)', sublabel: 'UTC+1' },
];
