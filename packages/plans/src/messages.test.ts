import { describe, expect, it } from 'vitest';
import { PLAN_NAMES, limitReachedMessage, limitWarningMessage, featureLockedMessage, planHighlights } from './index';

describe('mensajes en espanol de Mexico', () => {
  it('nombres de plan', () => {
    expect(PLAN_NAMES).toEqual({ free: 'Free', starter: 'Starter', pro: 'Pro', enterprise: 'Enterprise' });
  });

  it('limite alcanzado sugiere el plan minimo', () => {
    expect(limitReachedMessage('catalogItems', 'free', 100)).toBe(
      'Llegaste al límite de 100 productos de tu plan Free. Mejora a Starter para agregar más.'
    );
  });

  it('aviso al 80%', () => {
    expect(limitWarningMessage('crmContacts', 160, 200)).toBe(
      'Llevas 160 de 200 clientes de tu plan (80%).'
    );
  });

  it('funcion bloqueada', () => {
    expect(featureLockedMessage('pos.returns')).toBe('Disponible desde Pro.');
  });

  it('limite sin plan superior', () => {
    expect(limitReachedMessage('users', 'enterprise', 25)).toBe(
      'Llegaste al límite de 25 usuarios de tu plan Enterprise. Contacta a tu ejecutivo para ampliarlo.'
    );
  });

  it('singular y plural correctos para establecimientos', () => {
    expect(limitReachedMessage('branches', 'free', 1)).toBe(
      'Llegaste al límite de 1 establecimiento de tu plan Free. Mejora a Pro para agregar más.'
    );
    expect(limitReachedMessage('branches', 'pro', 3)).toBe(
      'Llegaste al límite de 3 establecimientos de tu plan Pro. Mejora a Enterprise para agregar más.'
    );
  });

  it('planHighlights sale de la tabla de limites', () => {
    expect(planHighlights('free')).toEqual([
      '1 establecimiento',
      '1 usuario',
      'Hasta 100 productos',
      '20 órdenes de servicio al mes',
      'Hasta 200 clientes',
      '10 consultas de IA al mes',
      'Solo app móvil (POS, sin internet y fiado)',
    ]);
    expect(planHighlights('pro').slice(0, 3)).toEqual(['3 establecimientos', '10 usuarios', 'Hasta 10,000 productos']);
    expect(planHighlights('enterprise')[2]).toBe('Productos ilimitados');
  });
});
