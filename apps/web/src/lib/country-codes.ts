export interface CountryDialCode {
  iso2: string;
  name: string;
  nameEn: string;
  dialCode: string;
  flag: string;
}

export const COUNTRY_CODES: CountryDialCode[] = [
  { iso2: 'MX', name: 'México', nameEn: 'Mexico', dialCode: '+52', flag: '🇲🇽' },
  { iso2: 'US', name: 'Estados Unidos', nameEn: 'United States', dialCode: '+1', flag: '🇺🇸' },
  { iso2: 'AF', name: 'Afganistán', nameEn: 'Afghanistan', dialCode: '+93', flag: '🇦🇫' },
  { iso2: 'AL', name: 'Albania', nameEn: 'Albania', dialCode: '+355', flag: '🇦🇱' },
  { iso2: 'DE', name: 'Alemania', nameEn: 'Germany', dialCode: '+49', flag: '🇩🇪' },
  { iso2: 'AD', name: 'Andorra', nameEn: 'Andorra', dialCode: '+376', flag: '🇦🇩' },
  { iso2: 'AO', name: 'Angola', nameEn: 'Angola', dialCode: '+244', flag: '🇦🇴' },
  { iso2: 'AG', name: 'Antigua y Barbuda', nameEn: 'Antigua and Barbuda', dialCode: '+1268', flag: '🇦🇬' },
  { iso2: 'SA', name: 'Arabia Saudita', nameEn: 'Saudi Arabia', dialCode: '+966', flag: '🇸🇦' },
  { iso2: 'DZ', name: 'Argelia', nameEn: 'Algeria', dialCode: '+213', flag: '🇩🇿' },
  { iso2: 'AR', name: 'Argentina', nameEn: 'Argentina', dialCode: '+54', flag: '🇦🇷' },
  { iso2: 'AM', name: 'Armenia', nameEn: 'Armenia', dialCode: '+374', flag: '🇦🇲' },
  { iso2: 'AU', name: 'Australia', nameEn: 'Australia', dialCode: '+61', flag: '🇦🇺' },
  { iso2: 'AT', name: 'Austria', nameEn: 'Austria', dialCode: '+43', flag: '🇦🇹' },
  { iso2: 'AZ', name: 'Azerbaiyán', nameEn: 'Azerbaijan', dialCode: '+994', flag: '🇦🇿' },
  { iso2: 'BS', name: 'Bahamas', nameEn: 'Bahamas', dialCode: '+1242', flag: '🇧🇸' },
  { iso2: 'BD', name: 'Bangladés', nameEn: 'Bangladesh', dialCode: '+880', flag: '🇧🇩' },
  { iso2: 'BB', name: 'Barbados', nameEn: 'Barbados', dialCode: '+1246', flag: '🇧🇧' },
  { iso2: 'BH', name: 'Baréin', nameEn: 'Bahrain', dialCode: '+973', flag: '🇧🇭' },
  { iso2: 'BE', name: 'Bélgica', nameEn: 'Belgium', dialCode: '+32', flag: '🇧🇪' },
  { iso2: 'BZ', name: 'Belice', nameEn: 'Belize', dialCode: '+501', flag: '🇧🇿' },
  { iso2: 'BJ', name: 'Benín', nameEn: 'Benin', dialCode: '+229', flag: '🇧🇯' },
  { iso2: 'BY', name: 'Bielorrusia', nameEn: 'Belarus', dialCode: '+375', flag: '🇧🇾' },
  { iso2: 'MM', name: 'Birmania (Myanmar)', nameEn: 'Myanmar', dialCode: '+95', flag: '🇲🇲' },
  { iso2: 'BO', name: 'Bolivia', nameEn: 'Bolivia', dialCode: '+591', flag: '🇧🇴' },
  { iso2: 'BA', name: 'Bosnia y Herzegovina', nameEn: 'Bosnia and Herzegovina', dialCode: '+387', flag: '🇧🇦' },
  { iso2: 'BW', name: 'Botsuana', nameEn: 'Botswana', dialCode: '+267', flag: '🇧🇼' },
  { iso2: 'BR', name: 'Brasil', nameEn: 'Brazil', dialCode: '+55', flag: '🇧🇷' },
  { iso2: 'BN', name: 'Brunéi', nameEn: 'Brunei', dialCode: '+673', flag: '🇧🇳' },
  { iso2: 'BG', name: 'Bulgaria', nameEn: 'Bulgaria', dialCode: '+359', flag: '🇧🇬' },
  { iso2: 'BF', name: 'Burkina Faso', nameEn: 'Burkina Faso', dialCode: '+226', flag: '🇧🇫' },
  { iso2: 'BI', name: 'Burundi', nameEn: 'Burundi', dialCode: '+257', flag: '🇧🇮' },
  { iso2: 'BT', name: 'Bután', nameEn: 'Bhutan', dialCode: '+975', flag: '🇧🇹' },
  { iso2: 'CV', name: 'Cabo Verde', nameEn: 'Cape Verde', dialCode: '+238', flag: '🇨🇻' },
  { iso2: 'KH', name: 'Camboya', nameEn: 'Cambodia', dialCode: '+855', flag: '🇰🇭' },
  { iso2: 'CM', name: 'Camerún', nameEn: 'Cameroon', dialCode: '+237', flag: '🇨🇲' },
  { iso2: 'CA', name: 'Canadá', nameEn: 'Canada', dialCode: '+1', flag: '🇨🇦' },
  { iso2: 'QA', name: 'Catar', nameEn: 'Qatar', dialCode: '+974', flag: '🇶🇦' },
  { iso2: 'TD', name: 'Chad', nameEn: 'Chad', dialCode: '+235', flag: '🇹🇩' },
  { iso2: 'CL', name: 'Chile', nameEn: 'Chile', dialCode: '+56', flag: '🇨🇱' },
  { iso2: 'CN', name: 'China', nameEn: 'China', dialCode: '+86', flag: '🇨🇳' },
  { iso2: 'CY', name: 'Chipre', nameEn: 'Cyprus', dialCode: '+357', flag: '🇨🇾' },
  { iso2: 'CO', name: 'Colombia', nameEn: 'Colombia', dialCode: '+57', flag: '🇨🇴' },
  { iso2: 'KM', name: 'Comoras', nameEn: 'Comoros', dialCode: '+269', flag: '🇰🇲' },
  { iso2: 'CG', name: 'Congo', nameEn: 'Congo', dialCode: '+242', flag: '🇨🇬' },
  { iso2: 'CD', name: 'Congo (RDC)', nameEn: 'DR Congo', dialCode: '+243', flag: '🇨🇩' },
  { iso2: 'KP', name: 'Corea del Norte', nameEn: 'North Korea', dialCode: '+850', flag: '🇰🇵' },
  { iso2: 'KR', name: 'Corea del Sur', nameEn: 'South Korea', dialCode: '+82', flag: '🇰🇷' },
  { iso2: 'CI', name: 'Costa de Marfil', nameEn: 'Ivory Coast', dialCode: '+225', flag: '🇨🇮' },
  { iso2: 'CR', name: 'Costa Rica', nameEn: 'Costa Rica', dialCode: '+506', flag: '🇨🇷' },
  { iso2: 'HR', name: 'Croacia', nameEn: 'Croatia', dialCode: '+385', flag: '🇭🇷' },
  { iso2: 'CU', name: 'Cuba', nameEn: 'Cuba', dialCode: '+53', flag: '🇨🇺' },
  { iso2: 'DK', name: 'Dinamarca', nameEn: 'Denmark', dialCode: '+45', flag: '🇩🇰' },
  { iso2: 'DM', name: 'Dominica', nameEn: 'Dominica', dialCode: '+1767', flag: '🇩🇲' },
  { iso2: 'EC', name: 'Ecuador', nameEn: 'Ecuador', dialCode: '+593', flag: '🇪🇨' },
  { iso2: 'EG', name: 'Egipto', nameEn: 'Egypt', dialCode: '+20', flag: '🇪🇬' },
  { iso2: 'SV', name: 'El Salvador', nameEn: 'El Salvador', dialCode: '+503', flag: '🇸🇻' },
  { iso2: 'AE', name: 'Emiratos Árabes Unidos', nameEn: 'United Arab Emirates', dialCode: '+971', flag: '🇦🇪' },
  { iso2: 'ER', name: 'Eritrea', nameEn: 'Eritrea', dialCode: '+291', flag: '🇪🇷' },
  { iso2: 'SK', name: 'Eslovaquia', nameEn: 'Slovakia', dialCode: '+421', flag: '🇸🇰' },
  { iso2: 'SI', name: 'Eslovenia', nameEn: 'Slovenia', dialCode: '+386', flag: '🇸🇮' },
  { iso2: 'ES', name: 'España', nameEn: 'Spain', dialCode: '+34', flag: '🇪🇸' },
  { iso2: 'EE', name: 'Estonia', nameEn: 'Estonia', dialCode: '+372', flag: '🇪🇪' },
  { iso2: 'SZ', name: 'Esuatini', nameEn: 'Eswatini', dialCode: '+268', flag: '🇸🇿' },
  { iso2: 'ET', name: 'Etiopía', nameEn: 'Ethiopia', dialCode: '+251', flag: '🇪🇹' },
  { iso2: 'PH', name: 'Filipinas', nameEn: 'Philippines', dialCode: '+63', flag: '🇵🇭' },
  { iso2: 'FI', name: 'Finlandia', nameEn: 'Finland', dialCode: '+358', flag: '🇫🇮' },
  { iso2: 'FJ', name: 'Fiyi', nameEn: 'Fiji', dialCode: '+679', flag: '🇫🇯' },
  { iso2: 'FR', name: 'Francia', nameEn: 'France', dialCode: '+33', flag: '🇫🇷' },
  { iso2: 'GA', name: 'Gabón', nameEn: 'Gabon', dialCode: '+241', flag: '🇬🇦' },
  { iso2: 'GM', name: 'Gambia', nameEn: 'Gambia', dialCode: '+220', flag: '🇬🇲' },
  { iso2: 'GE', name: 'Georgia', nameEn: 'Georgia', dialCode: '+995', flag: '🇬🇪' },
  { iso2: 'GH', name: 'Ghana', nameEn: 'Ghana', dialCode: '+233', flag: '🇬🇭' },
  { iso2: 'GD', name: 'Granada', nameEn: 'Grenada', dialCode: '+1473', flag: '🇬🇩' },
  { iso2: 'GR', name: 'Grecia', nameEn: 'Greece', dialCode: '+30', flag: '🇬🇷' },
  { iso2: 'GT', name: 'Guatemala', nameEn: 'Guatemala', dialCode: '+502', flag: '🇬🇹' },
  { iso2: 'GN', name: 'Guinea', nameEn: 'Guinea', dialCode: '+224', flag: '🇬🇳' },
  { iso2: 'GQ', name: 'Guinea Ecuatorial', nameEn: 'Equatorial Guinea', dialCode: '+240', flag: '🇬🇶' },
  { iso2: 'GW', name: 'Guinea-Bisáu', nameEn: 'Guinea-Bissau', dialCode: '+245', flag: '🇬🇼' },
  { iso2: 'GY', name: 'Guyana', nameEn: 'Guyana', dialCode: '+592', flag: '🇬🇾' },
  { iso2: 'HT', name: 'Haití', nameEn: 'Haiti', dialCode: '+509', flag: '🇭🇹' },
  { iso2: 'HN', name: 'Honduras', nameEn: 'Honduras', dialCode: '+504', flag: '🇭🇳' },
  { iso2: 'HK', name: 'Hong Kong', nameEn: 'Hong Kong', dialCode: '+852', flag: '🇭🇰' },
  { iso2: 'HU', name: 'Hungría', nameEn: 'Hungary', dialCode: '+36', flag: '🇭🇺' },
  { iso2: 'IN', name: 'India', nameEn: 'India', dialCode: '+91', flag: '🇮🇳' },
  { iso2: 'ID', name: 'Indonesia', nameEn: 'Indonesia', dialCode: '+62', flag: '🇮🇩' },
  { iso2: 'IQ', name: 'Irak', nameEn: 'Iraq', dialCode: '+964', flag: '🇮🇶' },
  { iso2: 'IR', name: 'Irán', nameEn: 'Iran', dialCode: '+98', flag: '🇮🇷' },
  { iso2: 'IE', name: 'Irlanda', nameEn: 'Ireland', dialCode: '+353', flag: '🇮🇪' },
  { iso2: 'IS', name: 'Islandia', nameEn: 'Iceland', dialCode: '+354', flag: '🇮🇸' },
  { iso2: 'MH', name: 'Islas Marshall', nameEn: 'Marshall Islands', dialCode: '+692', flag: '🇲🇭' },
  { iso2: 'SB', name: 'Islas Salomón', nameEn: 'Solomon Islands', dialCode: '+677', flag: '🇸🇧' },
  { iso2: 'IL', name: 'Israel', nameEn: 'Israel', dialCode: '+972', flag: '🇮🇱' },
  { iso2: 'IT', name: 'Italia', nameEn: 'Italy', dialCode: '+39', flag: '🇮🇹' },
  { iso2: 'JM', name: 'Jamaica', nameEn: 'Jamaica', dialCode: '+1876', flag: '🇯🇲' },
  { iso2: 'JP', name: 'Japón', nameEn: 'Japan', dialCode: '+81', flag: '🇯🇵' },
  { iso2: 'JO', name: 'Jordania', nameEn: 'Jordan', dialCode: '+962', flag: '🇯🇴' },
  { iso2: 'KZ', name: 'Kazajistán', nameEn: 'Kazakhstan', dialCode: '+7', flag: '🇰🇿' },
  { iso2: 'KE', name: 'Kenia', nameEn: 'Kenya', dialCode: '+254', flag: '🇰🇪' },
  { iso2: 'KG', name: 'Kirguistán', nameEn: 'Kyrgyzstan', dialCode: '+996', flag: '🇰🇬' },
  { iso2: 'KI', name: 'Kiribati', nameEn: 'Kiribati', dialCode: '+686', flag: '🇰🇮' },
  { iso2: 'KW', name: 'Kuwait', nameEn: 'Kuwait', dialCode: '+965', flag: '🇰🇼' },
  { iso2: 'LA', name: 'Laos', nameEn: 'Laos', dialCode: '+856', flag: '🇱🇦' },
  { iso2: 'LS', name: 'Lesoto', nameEn: 'Lesotho', dialCode: '+266', flag: '🇱🇸' },
  { iso2: 'LV', name: 'Letonia', nameEn: 'Latvia', dialCode: '+371', flag: '🇱🇻' },
  { iso2: 'LB', name: 'Líbano', nameEn: 'Lebanon', dialCode: '+961', flag: '🇱🇧' },
  { iso2: 'LR', name: 'Liberia', nameEn: 'Liberia', dialCode: '+231', flag: '🇱🇷' },
  { iso2: 'LY', name: 'Libia', nameEn: 'Libya', dialCode: '+218', flag: '🇱🇾' },
  { iso2: 'LI', name: 'Liechtenstein', nameEn: 'Liechtenstein', dialCode: '+423', flag: '🇱🇮' },
  { iso2: 'LT', name: 'Lituania', nameEn: 'Lithuania', dialCode: '+370', flag: '🇱🇹' },
  { iso2: 'LU', name: 'Luxemburgo', nameEn: 'Luxembourg', dialCode: '+352', flag: '🇱🇺' },
  { iso2: 'MK', name: 'Macedonia del Norte', nameEn: 'North Macedonia', dialCode: '+389', flag: '🇲🇰' },
  { iso2: 'MG', name: 'Madagascar', nameEn: 'Madagascar', dialCode: '+261', flag: '🇲🇬' },
  { iso2: 'MY', name: 'Malasia', nameEn: 'Malaysia', dialCode: '+60', flag: '🇲🇾' },
  { iso2: 'MW', name: 'Malaui', nameEn: 'Malawi', dialCode: '+265', flag: '🇲🇼' },
  { iso2: 'MV', name: 'Maldivas', nameEn: 'Maldives', dialCode: '+960', flag: '🇲🇻' },
  { iso2: 'ML', name: 'Malí', nameEn: 'Mali', dialCode: '+223', flag: '🇲🇱' },
  { iso2: 'MT', name: 'Malta', nameEn: 'Malta', dialCode: '+356', flag: '🇲🇹' },
  { iso2: 'MA', name: 'Marruecos', nameEn: 'Morocco', dialCode: '+212', flag: '🇲🇦' },
  { iso2: 'MU', name: 'Mauricio', nameEn: 'Mauritius', dialCode: '+230', flag: '🇲🇺' },
  { iso2: 'MR', name: 'Mauritania', nameEn: 'Mauritania', dialCode: '+222', flag: '🇲🇷' },
  { iso2: 'FM', name: 'Micronesia', nameEn: 'Micronesia', dialCode: '+691', flag: '🇫🇲' },
  { iso2: 'MD', name: 'Moldavia', nameEn: 'Moldova', dialCode: '+373', flag: '🇲🇩' },
  { iso2: 'MC', name: 'Mónaco', nameEn: 'Monaco', dialCode: '+377', flag: '🇲🇨' },
  { iso2: 'MN', name: 'Mongolia', nameEn: 'Mongolia', dialCode: '+976', flag: '🇲🇳' },
  { iso2: 'ME', name: 'Montenegro', nameEn: 'Montenegro', dialCode: '+382', flag: '🇲🇪' },
  { iso2: 'MZ', name: 'Mozambique', nameEn: 'Mozambique', dialCode: '+258', flag: '🇲🇿' },
  { iso2: 'NA', name: 'Namibia', nameEn: 'Namibia', dialCode: '+264', flag: '🇳🇦' },
  { iso2: 'NR', name: 'Nauru', nameEn: 'Nauru', dialCode: '+674', flag: '🇳🇷' },
  { iso2: 'NP', name: 'Nepal', nameEn: 'Nepal', dialCode: '+977', flag: '🇳🇵' },
  { iso2: 'NI', name: 'Nicaragua', nameEn: 'Nicaragua', dialCode: '+505', flag: '🇳🇮' },
  { iso2: 'NE', name: 'Níger', nameEn: 'Niger', dialCode: '+227', flag: '🇳🇪' },
  { iso2: 'NG', name: 'Nigeria', nameEn: 'Nigeria', dialCode: '+234', flag: '🇳🇬' },
  { iso2: 'NO', name: 'Noruega', nameEn: 'Norway', dialCode: '+47', flag: '🇳🇴' },
  { iso2: 'NZ', name: 'Nueva Zelanda', nameEn: 'New Zealand', dialCode: '+64', flag: '🇳🇿' },
  { iso2: 'OM', name: 'Omán', nameEn: 'Oman', dialCode: '+968', flag: '🇴🇲' },
  { iso2: 'NL', name: 'Países Bajos', nameEn: 'Netherlands', dialCode: '+31', flag: '🇳🇱' },
  { iso2: 'PK', name: 'Pakistán', nameEn: 'Pakistan', dialCode: '+92', flag: '🇵🇰' },
  { iso2: 'PW', name: 'Palaos', nameEn: 'Palau', dialCode: '+680', flag: '🇵🇼' },
  { iso2: 'PS', name: 'Palestina', nameEn: 'Palestine', dialCode: '+970', flag: '🇵🇸' },
  { iso2: 'PA', name: 'Panamá', nameEn: 'Panama', dialCode: '+507', flag: '🇵🇦' },
  { iso2: 'PG', name: 'Papúa Nueva Guinea', nameEn: 'Papua New Guinea', dialCode: '+675', flag: '🇵🇬' },
  { iso2: 'PY', name: 'Paraguay', nameEn: 'Paraguay', dialCode: '+595', flag: '🇵🇾' },
  { iso2: 'PE', name: 'Perú', nameEn: 'Peru', dialCode: '+51', flag: '🇵🇪' },
  { iso2: 'PL', name: 'Polonia', nameEn: 'Poland', dialCode: '+48', flag: '🇵🇱' },
  { iso2: 'PT', name: 'Portugal', nameEn: 'Portugal', dialCode: '+351', flag: '🇵🇹' },
  { iso2: 'PR', name: 'Puerto Rico', nameEn: 'Puerto Rico', dialCode: '+1787', flag: '🇵🇷' },
  { iso2: 'GB', name: 'Reino Unido', nameEn: 'United Kingdom', dialCode: '+44', flag: '🇬🇧' },
  { iso2: 'CF', name: 'República Centroafricana', nameEn: 'Central African Republic', dialCode: '+236', flag: '🇨🇫' },
  { iso2: 'CZ', name: 'República Checa', nameEn: 'Czech Republic', dialCode: '+420', flag: '🇨🇿' },
  { iso2: 'DO', name: 'República Dominicana', nameEn: 'Dominican Republic', dialCode: '+1809', flag: '🇩🇴' },
  { iso2: 'RW', name: 'Ruanda', nameEn: 'Rwanda', dialCode: '+250', flag: '🇷🇼' },
  { iso2: 'RO', name: 'Rumania', nameEn: 'Romania', dialCode: '+40', flag: '🇷🇴' },
  { iso2: 'RU', name: 'Rusia', nameEn: 'Russia', dialCode: '+7', flag: '🇷🇺' },
  { iso2: 'WS', name: 'Samoa', nameEn: 'Samoa', dialCode: '+685', flag: '🇼🇸' },
  { iso2: 'KN', name: 'San Cristóbal y Nieves', nameEn: 'Saint Kitts and Nevis', dialCode: '+1869', flag: '🇰🇳' },
  { iso2: 'SM', name: 'San Marino', nameEn: 'San Marino', dialCode: '+378', flag: '🇸🇲' },
  { iso2: 'VC', name: 'San Vicente y las Granadinas', nameEn: 'Saint Vincent and the Grenadines', dialCode: '+1784', flag: '🇻🇨' },
  { iso2: 'LC', name: 'Santa Lucía', nameEn: 'Saint Lucia', dialCode: '+1758', flag: '🇱🇨' },
  { iso2: 'ST', name: 'Santo Tomé y Príncipe', nameEn: 'Sao Tome and Principe', dialCode: '+239', flag: '🇸🇹' },
  { iso2: 'SN', name: 'Senegal', nameEn: 'Senegal', dialCode: '+221', flag: '🇸🇳' },
  { iso2: 'RS', name: 'Serbia', nameEn: 'Serbia', dialCode: '+381', flag: '🇷🇸' },
  { iso2: 'SC', name: 'Seychelles', nameEn: 'Seychelles', dialCode: '+248', flag: '🇸🇨' },
  { iso2: 'SL', name: 'Sierra Leona', nameEn: 'Sierra Leone', dialCode: '+232', flag: '🇸🇱' },
  { iso2: 'SG', name: 'Singapur', nameEn: 'Singapore', dialCode: '+65', flag: '🇸🇬' },
  { iso2: 'SY', name: 'Siria', nameEn: 'Syria', dialCode: '+963', flag: '🇸🇾' },
  { iso2: 'SO', name: 'Somalia', nameEn: 'Somalia', dialCode: '+252', flag: '🇸🇴' },
  { iso2: 'LK', name: 'Sri Lanka', nameEn: 'Sri Lanka', dialCode: '+94', flag: '🇱🇰' },
  { iso2: 'ZA', name: 'Sudáfrica', nameEn: 'South Africa', dialCode: '+27', flag: '🇿🇦' },
  { iso2: 'SD', name: 'Sudán', nameEn: 'Sudan', dialCode: '+249', flag: '🇸🇩' },
  { iso2: 'SS', name: 'Sudán del Sur', nameEn: 'South Sudan', dialCode: '+211', flag: '🇸🇸' },
  { iso2: 'SE', name: 'Suecia', nameEn: 'Sweden', dialCode: '+46', flag: '🇸🇪' },
  { iso2: 'CH', name: 'Suiza', nameEn: 'Switzerland', dialCode: '+41', flag: '🇨🇭' },
  { iso2: 'SR', name: 'Surinam', nameEn: 'Suriname', dialCode: '+597', flag: '🇸🇷' },
  { iso2: 'TH', name: 'Tailandia', nameEn: 'Thailand', dialCode: '+66', flag: '🇹🇭' },
  { iso2: 'TW', name: 'Taiwán', nameEn: 'Taiwan', dialCode: '+886', flag: '🇹🇼' },
  { iso2: 'TZ', name: 'Tanzania', nameEn: 'Tanzania', dialCode: '+255', flag: '🇹🇿' },
  { iso2: 'TJ', name: 'Tayikistán', nameEn: 'Tajikistan', dialCode: '+992', flag: '🇹🇯' },
  { iso2: 'TL', name: 'Timor Oriental', nameEn: 'Timor-Leste', dialCode: '+670', flag: '🇹🇱' },
  { iso2: 'TG', name: 'Togo', nameEn: 'Togo', dialCode: '+228', flag: '🇹🇬' },
  { iso2: 'TO', name: 'Tonga', nameEn: 'Tonga', dialCode: '+676', flag: '🇹🇴' },
  { iso2: 'TT', name: 'Trinidad y Tobago', nameEn: 'Trinidad and Tobago', dialCode: '+1868', flag: '🇹🇹' },
  { iso2: 'TN', name: 'Túnez', nameEn: 'Tunisia', dialCode: '+216', flag: '🇹🇳' },
  { iso2: 'TM', name: 'Turkmenistán', nameEn: 'Turkmenistan', dialCode: '+993', flag: '🇹🇲' },
  { iso2: 'TR', name: 'Turquía', nameEn: 'Turkey', dialCode: '+90', flag: '🇹🇷' },
  { iso2: 'TV', name: 'Tuvalu', nameEn: 'Tuvalu', dialCode: '+688', flag: '🇹🇻' },
  { iso2: 'UA', name: 'Ucrania', nameEn: 'Ukraine', dialCode: '+380', flag: '🇺🇦' },
  { iso2: 'UG', name: 'Uganda', nameEn: 'Uganda', dialCode: '+256', flag: '🇺🇬' },
  { iso2: 'UY', name: 'Uruguay', nameEn: 'Uruguay', dialCode: '+598', flag: '🇺🇾' },
  { iso2: 'UZ', name: 'Uzbekistán', nameEn: 'Uzbekistan', dialCode: '+998', flag: '🇺🇿' },
  { iso2: 'VU', name: 'Vanuatu', nameEn: 'Vanuatu', dialCode: '+678', flag: '🇻🇺' },
  { iso2: 'VA', name: 'Vaticano', nameEn: 'Vatican City', dialCode: '+379', flag: '🇻🇦' },
  { iso2: 'VE', name: 'Venezuela', nameEn: 'Venezuela', dialCode: '+58', flag: '🇻🇪' },
  { iso2: 'VN', name: 'Vietnam', nameEn: 'Vietnam', dialCode: '+84', flag: '🇻🇳' },
  { iso2: 'YE', name: 'Yemen', nameEn: 'Yemen', dialCode: '+967', flag: '🇾🇪' },
  { iso2: 'DJ', name: 'Yibuti', nameEn: 'Djibouti', dialCode: '+253', flag: '🇩🇯' },
  { iso2: 'ZM', name: 'Zambia', nameEn: 'Zambia', dialCode: '+260', flag: '🇿🇲' },
  { iso2: 'ZW', name: 'Zimbabue', nameEn: 'Zimbabwe', dialCode: '+263', flag: '🇿🇼' },
];

const SORTED_BY_DIAL_LENGTH = [...COUNTRY_CODES].sort(
  (a, b) => b.dialCode.length - a.dialCode.length
);

export function getCountryByIso2(iso2: string): CountryDialCode {
  return (
    COUNTRY_CODES.find((c) => c.iso2 === iso2) ||
    COUNTRY_CODES[0]
  );
}

export function parsePhoneWithCountryCode(
  rawPhone?: string,
  defaultIso2 = 'MX'
): { countryIso2: string; dialCode: string; nationalNumber: string } {
  const fallback = getCountryByIso2(defaultIso2);
  const trimmed = (rawPhone || '').trim();
  if (!trimmed) {
    return {
      countryIso2: fallback.iso2,
      dialCode: fallback.dialCode,
      nationalNumber: '',
    };
  }

  if (trimmed.startsWith('+')) {
    const compact = '+' + trimmed.slice(1).replace(/\D/g, '');
    const matched = SORTED_BY_DIAL_LENGTH.find((c) => compact.startsWith(c.dialCode));
    if (matched) {
      const national = compact.slice(matched.dialCode.length).slice(0, 10);
      return {
        countryIso2: matched.iso2,
        dialCode: matched.dialCode,
        nationalNumber: national,
      };
    }
  }

  const digits = trimmed.replace(/\D/g, '');
  if (digits.length > 10) {
    const withPlus = `+${digits}`;
    const matched = SORTED_BY_DIAL_LENGTH.find(
      (c) => withPlus.startsWith(c.dialCode) && digits.length - (c.dialCode.length - 1) <= 10
    );
    if (matched) {
      return {
        countryIso2: matched.iso2,
        dialCode: matched.dialCode,
        nationalNumber: digits.slice(matched.dialCode.length - 1).slice(0, 10),
      };
    }
  }

  return {
    countryIso2: fallback.iso2,
    dialCode: fallback.dialCode,
    nationalNumber: digits.slice(0, 10),
  };
}

export function formatPhoneWithCountryCode(
  dialCode: string,
  nationalNumber: string
): string {
  const digits = (nationalNumber || '').replace(/\D/g, '').slice(0, 10);
  if (!digits) return '';
  return `${dialCode} ${digits}`;
}
