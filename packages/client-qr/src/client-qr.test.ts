import { describe, expect, it } from 'vitest';
import {
  SHORT_CODE_ALPHABET, buildQrUrl, formatShortCode, generateShortCode, generateToken, isValidToken,
  maskPhone, normalizeEmail, normalizeShortCode, parseQrValue, phoneKey, toBase64Url,
} from './index';

const seeded = (seed: number) => (n: number) => {
  const out = new Uint8Array(n);
  let s = seed;
  for (let i = 0; i < n; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; out[i] = (s >> 8) & 255; }
  return out;
};
const cryptoRandom = (n: number) => crypto.getRandomValues(new Uint8Array(n));

describe('token', () => {
  it('base64url sin relleno ni +/', () => {
    expect(toBase64Url(new Uint8Array([251, 255, 254]))).toBe('-__-');
    expect(toBase64Url(new Uint8Array([1]))).toBe('AQ');
  });
  it('128 bits -> 22 caracteres validos y distintos', () => {
    const a = generateToken(cryptoRandom);
    const b = generateToken(cryptoRandom);
    expect(a).toHaveLength(22);
    expect(isValidToken(a)).toBe(true);
    expect(a).not.toBe(b);
  });
  it('rechaza una fuente con longitud incorrecta', () => {
    expect(() => generateToken(() => new Uint8Array(4))).toThrow();
  });
});

describe('codigo corto', () => {
  it('8 caracteres solo del alfabeto, sin 0 O 1 I L', () => {
    for (let i = 0; i < 200; i++) {
      const code = generateShortCode(seeded(i + 1));
      expect(code).toMatch(/^[2-9A-HJKMNP-Z]{8}$/);
      expect(code).not.toMatch(/[01OIL]/);
    }
    expect(SHORT_CODE_ALPHABET).toHaveLength(31);
  });
  it('normaliza entrada manual', () => {
    expect(normalizeShortCode(' abcd-efgh ')).toBe('ABCDEFGH');
    expect(normalizeShortCode('ABCD EFGH')).toBe('ABCDEFGH');
    expect(normalizeShortCode('ABCD-EFG0')).toBeNull();
    expect(normalizeShortCode('ABC')).toBeNull();
    expect(normalizeShortCode(42)).toBeNull();
    expect(formatShortCode('ABCDEFGH')).toBe('ABCD-EFGH');
  });
});

describe('urls', () => {
  const token = generateToken(cryptoRandom);
  it('construye y lee las tres rutas', () => {
    for (const [kind, p] of [['client', 'c'], ['ticket', 't'], ['branch', 'b']] as const) {
      const url = buildQrUrl('https://maat.app/', kind, token);
      expect(url).toBe(`https://maat.app/${p}/${token}`);
      expect(parseQrValue(url)).toEqual({ kind, token });
    }
  });
  it('acepta query, slash final y token suelto con tipo por defecto', () => {
    expect(parseQrValue(`https://x.test/c/${token}/?a=1`)).toEqual({ kind: 'client', token });
    expect(parseQrValue(token, 'client')).toEqual({ kind: 'client', token });
    expect(parseQrValue(token)).toBeNull();
  });
  it('rechaza basura', () => {
    expect(parseQrValue('hola')).toBeNull();
    expect(parseQrValue('https://x.test/z/abc')).toBeNull();
    expect(parseQrValue('https://x.test/c/corto')).toBeNull();
    expect(parseQrValue(null)).toBeNull();
    expect(() => buildQrUrl('https://maat.app', 'client', 'x')).toThrow();
  });
});

describe('personas', () => {
  it('telefono: clave por ultimos 10 digitos y mascara', () => {
    expect(phoneKey('+52 (55) 1234-5678')).toBe('5512345678');
    expect(phoneKey('5512345678')).toBe('5512345678');
    expect(phoneKey('123')).toBeNull();
    expect(maskPhone('+52 55 1234 5678')).toBe('*** *** 5678');
    expect(maskPhone('12')).toBe('');
  });
  it('correo normalizado', () => {
    expect(normalizeEmail('  Ana@Mail.COM ')).toBe('ana@mail.com');
    expect(normalizeEmail('nope')).toBeNull();
  });
});

import { CLIENT_QR_FUNCTIONS, classifyQrError, createClientQrApi } from './index';

describe('contrato', () => {
  it('el cliente tipado llama a la funcion correcta con sus datos', async () => {
    const calls: Array<[string, unknown]> = [];
    const api = createClientQrApi(async (name, data) => {
      calls.push([name, data]);
      return { ok: true } as never;
    });
    await api.addClientByQr({ businessId: 'b1', token: 'x' });
    await api.ensureMyClientQr();
    await api.getTicket({ token: 't' });
    expect(calls).toEqual([
      [CLIENT_QR_FUNCTIONS.addClientByQr, { businessId: 'b1', token: 'x' }],
      ['clientQr-ensureMyClientQr', {}],
      ['clientQr-getTicket', { token: 't' }],
    ]);
  });
  it('clasifica los errores', () => {
    expect(classifyQrError({ code: 'functions/not-found' })).toBe('invalid');
    expect(classifyQrError({ code: 'functions/resource-exhausted', details: { code: 'PLAN_LIMIT_REACHED' } })).toBe('limit');
    expect(classifyQrError({ code: 'functions/resource-exhausted', details: { code: 'QR_LOCKED' } })).toBe('locked');
    expect(classifyQrError({ code: 'functions/failed-precondition', details: { code: 'FEATURE_DISABLED' } })).toBe('disabled');
    expect(classifyQrError({ code: 'functions/failed-precondition', details: { code: 'BRANCH_OVER_LIMIT' } })).toBe('overLimitBranch');
    expect(classifyQrError({ code: 'functions/unavailable' })).toBe('offline');
    expect(classifyQrError(new Error('x'))).toBe('other');
  });
});
