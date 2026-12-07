import { describe, expect, it } from 'vitest';
import { PLAN_NAMES, limitReachedMessage, limitWarningMessage, featureLockedMessage } from './index';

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
});
