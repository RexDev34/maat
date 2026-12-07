import { describe, it, expect } from 'vitest';
import {
  canTransitionStatus,
  canDeliverOrder,
  validateDeposit,
  validateQuotationUpdate,
  calculateOrderBalance,
  calculateWarrantyDates,
  formatOrderFolio,
  isPublicTrackingValid,
  filterPublicTrackingData,
  buildWhatsAppNotificationMessage,
  generateWhatsAppLink,
  canAssignTech,
  calculateOrderProfit,
  shouldRetainPdf,
  calculatePickupWaitingPeriod,
  canDeclareAbandoned,
  buildPickupNotificationMessage,
  formatServiceItemSummary,
  validateCustomerSignature,
  buildServiceOrderChatContent,
} from './service-orders';
import {
  validateTermsAcceptance,
  getLegalPolicySections,
  getLegalPolicySummary,
  CURRENT_LEGAL_VERSION,
} from './legal-policies';
import { ServiceOrder } from '@maat/types';

describe('Service Orders Domain Logic', () => {
  describe('1. State Machine Transitions (canTransitionStatus)', () => {
    it('allows valid progressive lifecycle: RECIBIDO -> EN_PROCESO -> LISTO -> ENTREGADO', () => {
      expect(canTransitionStatus('RECIBIDO', 'EN_PROCESO')).toEqual({ allowed: true });
      expect(canTransitionStatus('EN_PROCESO', 'LISTO')).toEqual({ allowed: true });
      expect(canTransitionStatus('LISTO', 'ENTREGADO')).toEqual({ allowed: true });
    });

    it('allows rework transition: LISTO -> EN_PROCESO and EN_PROCESO -> RECIBIDO', () => {
      expect(canTransitionStatus('LISTO', 'EN_PROCESO')).toEqual({ allowed: true });
      expect(canTransitionStatus('EN_PROCESO', 'RECIBIDO')).toEqual({ allowed: true });
    });

    it('allows CANCELADO from any state prior to ENTREGADO', () => {
      expect(canTransitionStatus('RECIBIDO', 'CANCELADO')).toEqual({ allowed: true });
      expect(canTransitionStatus('EN_PROCESO', 'CANCELADO')).toEqual({ allowed: true });
      expect(canTransitionStatus('LISTO', 'CANCELADO')).toEqual({ allowed: true });
    });

    it('allows ABANDONADO from LISTO after 30-day waiting period', () => {
      expect(canTransitionStatus('LISTO', 'ABANDONADO')).toEqual({ allowed: true });
    });

    it('strictly forbids transitions once order is ENTREGADO, CANCELADO, or ABANDONADO (terminal states)', () => {
      expect(canTransitionStatus('ENTREGADO', 'RECIBIDO').allowed).toBe(false);
      expect(canTransitionStatus('ENTREGADO', 'EN_PROCESO').allowed).toBe(false);
      expect(canTransitionStatus('ENTREGADO', 'LISTO').allowed).toBe(false);
      expect(canTransitionStatus('ENTREGADO', 'CANCELADO').allowed).toBe(false);

      expect(canTransitionStatus('CANCELADO', 'RECIBIDO').allowed).toBe(false);
      expect(canTransitionStatus('CANCELADO', 'EN_PROCESO').allowed).toBe(false);
      expect(canTransitionStatus('CANCELADO', 'LISTO').allowed).toBe(false);
      expect(canTransitionStatus('CANCELADO', 'ENTREGADO').allowed).toBe(false);

      expect(canTransitionStatus('ABANDONADO', 'RECIBIDO').allowed).toBe(false);
      expect(canTransitionStatus('ABANDONADO', 'LISTO').allowed).toBe(false);
      expect(canTransitionStatus('ABANDONADO', 'ENTREGADO').allowed).toBe(false);
    });

    it('rejects transitioning to the same status', () => {
      expect(canTransitionStatus('RECIBIDO', 'RECIBIDO').allowed).toBe(false);
      expect(canTransitionStatus('EN_PROCESO', 'EN_PROCESO').allowed).toBe(false);
    });
  });

  describe('2. Delivery Validation (canDeliverOrder)', () => {
    it('blocks delivery when there is a pending balance', () => {
      const result = canDeliverOrder(250);
      expect(result.allowed).toBe(false);
      expect(result.reason).toContain('saldo pendiente');
    });

    it('blocks delivery even for minimal centavo balance', () => {
      const result = canDeliverOrder(0.5);
      expect(result.allowed).toBe(false);
    });

    it('allows delivery when balance is fully paid (0)', () => {
      expect(canDeliverOrder(0)).toEqual({ allowed: true });
    });
  });

  describe('3. Deposit & Quotation Validations', () => {
    it('validates deposit correctly', () => {
      // Valid cases
      expect(validateDeposit(0, 1000).valid).toBe(true);
      expect(validateDeposit(300, 1000).valid).toBe(true);
      expect(validateDeposit(1000, 1000).valid).toBe(true);

      // Invalid cases
      expect(validateDeposit(-50, 1000).valid).toBe(false);
      expect(validateDeposit(1200, 1000).valid).toBe(false);
      expect(validateDeposit(100, -500).valid).toBe(false);
    });

    it('validates quotation updates respecting already collected money', () => {
      // Total already paid = 500
      expect(validateQuotationUpdate(800, 500).valid).toBe(true);
      expect(validateQuotationUpdate(500, 500).valid).toBe(true);

      // Cannot lower quotation below what has already been collected
      const invalid = validateQuotationUpdate(400, 500);
      expect(invalid.valid).toBe(false);
      expect(invalid.error).toContain('no puede ser menor a lo ya cobrado');
    });
  });

  describe('4. Balance Calculation (calculateOrderBalance)', () => {
    it('calculates total collected and balance due from payments and refunds', () => {
      const payments = [
        { amount: 300, type: 'DEPOSIT' as const },
        { amount: 200, type: 'PAYMENT' as const },
      ];
      const result = calculateOrderBalance(1000, payments);
      expect(result.amountPaid).toBe(500);
      expect(result.balanceDue).toBe(500);
    });

    it('handles refunds properly', () => {
      const payments = [
        { amount: 500, type: 'DEPOSIT' as const },
        { amount: 100, type: 'REFUND' as const },
      ];
      const result = calculateOrderBalance(1000, payments);
      expect(result.amountPaid).toBe(400);
      expect(result.balanceDue).toBe(600);
    });

    it('never produces negative balance due', () => {
      const payments = [{ amount: 1200, type: 'PAYMENT' as const }];
      const result = calculateOrderBalance(1000, payments);
      expect(result.balanceDue).toBe(0);
    });
  });

  describe('5. Warranty Calculation (calculateWarrantyDates)', () => {
    it('sets warranty starting on delivery date and running 30 days by default', () => {
      const deliveryDate = new Date('2026-06-01T10:00:00Z');
      const warranty = calculateWarrantyDates(deliveryDate);

      expect(warranty.startsAt.toISOString()).toBe(deliveryDate.toISOString());
      
      const expectedEnd = new Date('2026-07-01T10:00:00Z');
      expect(warranty.endsAt.getDate()).toBe(expectedEnd.getDate());
      expect(warranty.endsAt.getMonth()).toBe(expectedEnd.getMonth());
    });

    it('supports custom warranty periods', () => {
      const deliveryDate = new Date('2026-06-01T10:00:00Z');
      const warranty = calculateWarrantyDates(deliveryDate, 90);
      const diffMs = warranty.endsAt.getTime() - warranty.startsAt.getTime();
      const diffDays = Math.round(diffMs / (24 * 60 * 60 * 1000));
      expect(diffDays).toBe(90);
    });
  });

  describe('6. Folio Formatting (formatOrderFolio)', () => {
    it('formats sequential numbers to 6-digit legible folio', () => {
      expect(formatOrderFolio(1)).toBe('OS-000001');
      expect(formatOrderFolio(123)).toBe('OS-000123');
      expect(formatOrderFolio(99999)).toBe('OS-099999');
    });

    it('handles custom prefix and padding', () => {
      expect(formatOrderFolio(42, 'REP', 4)).toBe('REP-0042');
    });
  });

  describe('7. Public Tracking Security and Expiration', () => {
    it('is always valid while the order is open', () => {
      expect(isPublicTrackingValid('RECIBIDO', null)).toBe(true);
      expect(isPublicTrackingValid('EN_PROCESO', null)).toBe(true);
      expect(isPublicTrackingValid('LISTO', null)).toBe(true);
    });

    it('is valid up to 30 days after closing', () => {
      const closedAt = new Date('2026-06-01T00:00:00Z');
      const withinWindow = new Date('2026-06-20T00:00:00Z'); // 19 days later
      expect(isPublicTrackingValid('ENTREGADO', closedAt, withinWindow, 30)).toBe(true);
      expect(isPublicTrackingValid('CANCELADO', closedAt, withinWindow, 30)).toBe(true);
    });

    it('expires after 30 days after closing', () => {
      const closedAt = new Date('2026-06-01T00:00:00Z');
      const expiredDate = new Date('2026-07-05T00:00:00Z'); // 34 days later
      expect(isPublicTrackingValid('ENTREGADO', closedAt, expiredDate, 30)).toBe(false);
      expect(isPublicTrackingValid('CANCELADO', closedAt, expiredDate, 30)).toBe(false);
    });

    it('filters private data and exposes ONLY safe tracking fields', () => {
      const mockOrder: ServiceOrder = {
        id: 'ord-123',
        businessId: 'biz-1',
        folio: 'OS-000123',
        folioNumber: 123,
        customerId: 'cust-1',
        customerName: 'Carlos Ramirez',
        customerPhone: '5512345678', // Sensitive
        customerEmail: 'carlos@example.com', // Sensitive
        consentWhatsApp: true,
        device: {
          type: 'smartphone',
          brand: 'Samsung',
          model: 'Galaxy S22',
          imeiOrSerial: '358291048291039', // Sensitive
          color: 'Negro',
          condition: 'Pantalla estrellada',
          problemDescription: 'No da imagen tras caída',
          accessories: 'Funda protectora',
          observations: 'Cliente molesto, atender rápido', // Sensitive internal notes
        },
        totalQuoted: 1800,
        amountPaid: 800,
        balanceDue: 1000,
        payments: [],
        status: 'EN_PROCESO',
        assignedTechId: 'user-tech-9', // Sensitive
        assignedTechName: 'Juan Tecnico', // Sensitive
        parts: [
          {
            productId: 'part-display-s22',
            productName: 'Pantalla OLED S22',
            quantity: 1,
            addedAt: new Date(),
            addedBy: 'user-tech-9',
            addedByName: 'Juan Tecnico',
          },
        ],
        publicTrackingToken: 'token-abc-123',
        publicTrackingTokenCreatedAt: new Date(),
        warrantyDays: 30,
        history: [
          {
            id: 'evt-1',
            type: 'CREATED',
            description: 'Orden recibida en mostrador',
            byUserId: 'u1',
            byUserName: 'Recepcion',
            timestamp: new Date('2026-06-01T10:00:00Z'),
          },
          {
            id: 'evt-2',
            type: 'STATUS_CHANGE',
            description: 'Técnico inició reparación',
            byUserId: 'u2',
            byUserName: 'Juan',
            timestamp: new Date('2026-06-01T12:00:00Z'),
            metadata: { nextStatus: 'EN_PROCESO' },
          },
        ],
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const publicData = filterPublicTrackingData(mockOrder);

      // Verify safe fields exist
      expect(publicData.status).toBe('EN_PROCESO');
      expect(publicData.brand).toBe('Samsung');
      expect(publicData.model).toBe('Galaxy S22');
      expect(publicData.customerName).toBe('Carlos Ramirez');
      expect(publicData.balanceDue).toBe(1000);
      expect(publicData.statusHistory).toHaveLength(2);

      // Explicitly verify sensitive fields are NOT present
      const rawObj = publicData as any;
      expect(rawObj.customerPhone).toBeUndefined();
      expect(rawObj.customerEmail).toBeUndefined();
      expect(rawObj.imeiOrSerial).toBeUndefined();
      expect(rawObj.assignedTechId).toBeUndefined();
      expect(rawObj.assignedTechName).toBeUndefined();
      expect(rawObj.parts).toBeUndefined();
      expect(rawObj.observations).toBeUndefined();
    });
  });

  describe('8. Assisted WhatsApp Notification', () => {
    it('builds clear, professional message with no fabricated legal clauses', () => {
      const message = buildWhatsAppNotificationMessage({
        businessName: 'Taller FixTech',
        customerName: 'Mariana',
        brand: 'Apple',
        model: 'iPhone 13',
        folio: 'OS-000456',
        balanceDue: 250,
      });

      expect(message).toContain('Mariana');
      expect(message).toContain('Apple iPhone 13');
      expect(message).toContain('OS-000456');
      expect(message).toContain('Saldo pendiente por liquidar: $250.00');
      expect(message).not.toContain('cláusula');
    });

    it('generates sanitized and encoded wa.me link', () => {
      const link = generateWhatsAppLink('+52 (55) 1234-5678', 'Hola Mariana');
      expect(link).toBe('https://wa.me/525512345678?text=Hola%20Mariana');
    });
  });

  describe('9. Technician Assignment Authorization (canAssignTech)', () => {
    it('allows a technician to take or unassign an order for themselves', () => {
      const takeResult = canAssignTech({
        orderStatus: 'RECIBIDO',
        currentUserId: 'tech-1',
        targetTechId: 'tech-1',
        userRole: 'CASHIER',
        hasManageStaffPermission: false,
      });
      expect(takeResult.allowed).toBe(true);

      const unassignResult = canAssignTech({
        orderStatus: 'EN_PROCESO',
        currentUserId: 'tech-1',
        targetTechId: null,
        userRole: 'CASHIER',
        hasManageStaffPermission: false,
      });
      expect(unassignResult.allowed).toBe(true);
    });

    it('forbids assigning to another technician without permission or manager role', () => {
      const result = canAssignTech({
        orderStatus: 'RECIBIDO',
        currentUserId: 'tech-1',
        targetTechId: 'tech-2',
        userRole: 'CASHIER',
        hasManageStaffPermission: false,
      });
      expect(result.allowed).toBe(false);
      expect(result.reason).toContain('permiso de gestión de equipo');
    });

    it('allows assigning to another technician if user has MANAGE_STAFF or OWNER/ADMIN', () => {
      const result = canAssignTech({
        orderStatus: 'RECIBIDO',
        currentUserId: 'owner-1',
        targetTechId: 'tech-2',
        userRole: 'OWNER',
        hasManageStaffPermission: true,
        targetTechIsActive: true,
      });
      expect(result.allowed).toBe(true);
    });

    it('blocks assigning to an inactive member', () => {
      const result = canAssignTech({
        orderStatus: 'RECIBIDO',
        currentUserId: 'owner-1',
        targetTechId: 'tech-inactive',
        userRole: 'OWNER',
        hasManageStaffPermission: true,
        targetTechIsActive: false,
      });
      expect(result.allowed).toBe(false);
      expect(result.reason).toContain('miembro inactivo');
    });

    it('blocks assignment modifications on closed orders', () => {
      const result = canAssignTech({
        orderStatus: 'ENTREGADO',
        currentUserId: 'owner-1',
        targetTechId: 'tech-1',
        userRole: 'OWNER',
        hasManageStaffPermission: true,
      });
      expect(result.allowed).toBe(false);
      expect(result.reason).toContain('orden cerrada');
    });
  });

  describe('10. Order Financials and Profit Calculation (calculateOrderProfit)', () => {
    it('accurately computes total parts cost and net profit', () => {
      const parts = [
        { unitCost: 150, quantity: 2 }, // 300
        { unitCost: 200, quantity: 1 }, // 200
      ];
      const result = calculateOrderProfit(1200, parts);
      expect(result.totalPartsCost).toBe(500);
      expect(result.netProfit).toBe(700);
    });
  });

  describe('11. Document Retention Logic (shouldRetainPdf)', () => {
    it('retains PDF if created within 30 days', () => {
      const now = new Date('2026-06-20T00:00:00Z');
      const pdfCreatedAt = new Date('2026-06-01T00:00:00Z'); // 19 days old

      const result = shouldRetainPdf({
        orderStatus: 'ENTREGADO',
        balanceDue: 0,
        pdfCreatedAt,
        now,
      });

      expect(result.shouldDelete).toBe(false);
    });

    it('extends retention past 30 days if order is still open', () => {
      const now = new Date('2026-07-15T00:00:00Z');
      const pdfCreatedAt = new Date('2026-06-01T00:00:00Z'); // 44 days old

      const result = shouldRetainPdf({
        orderStatus: 'EN_PROCESO',
        balanceDue: 0,
        pdfCreatedAt,
        now,
      });

      expect(result.shouldDelete).toBe(false);
      expect(result.extendReason).toContain('orden de servicio aún se encuentra abierta');
    });

    it('extends retention past 30 days if order has unpaid balance', () => {
      const now = new Date('2026-07-15T00:00:00Z');
      const pdfCreatedAt = new Date('2026-06-01T00:00:00Z'); // 44 days old

      const result = shouldRetainPdf({
        orderStatus: 'ENTREGADO',
        balanceDue: 350,
        pdfCreatedAt,
        now,
      });

      expect(result.shouldDelete).toBe(false);
      expect(result.extendReason).toContain('saldo pendiente');
    });

    it('marks for deletion if order is closed, fully paid, and older than 30 days', () => {
      const now = new Date('2026-07-15T00:00:00Z');
      const pdfCreatedAt = new Date('2026-06-01T00:00:00Z'); // 44 days old

      const result = shouldRetainPdf({
        orderStatus: 'ENTREGADO',
        balanceDue: 0,
        pdfCreatedAt,
        now,
      });

      expect(result.shouldDelete).toBe(true);
    });
  });

  describe('11. 30-Day Waiting Period and Abandonment Lifecycle', () => {
    it('calculates pickup waiting period correctly at day 0', () => {
      const readyAt = new Date('2026-07-01T12:00:00Z');
      const now = new Date('2026-07-01T14:00:00Z');

      const info = calculatePickupWaitingPeriod(readyAt, now, 30);
      expect(info.daysWaiting).toBe(0);
      expect(info.remainingDays).toBe(30);
      expect(info.isExpired).toBe(false);
      expect(info.urgencyLevel).toBe('NORMAL');
    });

    it('identifies milestone REMINDER at 15 days', () => {
      const readyAt = new Date('2026-07-01T00:00:00Z');
      const now = new Date('2026-07-16T12:00:00Z'); // 15 days

      const info = calculatePickupWaitingPeriod(readyAt, now, 30);
      expect(info.daysWaiting).toBe(15);
      expect(info.remainingDays).toBe(15);
      expect(info.isExpired).toBe(false);
      expect(info.urgencyLevel).toBe('REMINDER');
    });

    it('identifies milestone URGENT at 25 days', () => {
      const readyAt = new Date('2026-07-01T00:00:00Z');
      const now = new Date('2026-07-26T12:00:00Z'); // 25 days

      const info = calculatePickupWaitingPeriod(readyAt, now, 30);
      expect(info.daysWaiting).toBe(25);
      expect(info.remainingDays).toBe(5);
      expect(info.isExpired).toBe(false);
      expect(info.urgencyLevel).toBe('URGENT');
    });

    it('identifies EXPIRED when waiting period exceeds 30 days', () => {
      const readyAt = new Date('2026-07-01T00:00:00Z');
      const now = new Date('2026-08-02T00:00:00Z'); // 32 days

      const info = calculatePickupWaitingPeriod(readyAt, now, 30);
      expect(info.daysWaiting).toBe(32);
      expect(info.remainingDays).toBe(0);
      expect(info.isExpired).toBe(true);
      expect(info.urgencyLevel).toBe('EXPIRED');
      expect(info.badgeLabel).toContain('Plazo vencido');
    });

    it('canDeclareAbandoned only permits declaring abandonment if order is LISTO and >= 30 days', () => {
      const readyAt = new Date('2026-07-01T00:00:00Z');

      // Not ready (in process)
      const inProcess = canDeclareAbandoned({ status: 'EN_PROCESO', readyAt }, new Date('2026-08-05T00:00:00Z'));
      expect(inProcess.allowed).toBe(false);

      // Ready but only 10 days
      const premature = canDeclareAbandoned({ status: 'LISTO', readyAt }, new Date('2026-07-11T00:00:00Z'));
      expect(premature.allowed).toBe(false);
      expect(premature.reason).toContain('El periodo de espera aún no vence');

      // Ready and 31 days -> allowed
      const validAbandonment = canDeclareAbandoned({ status: 'LISTO', readyAt }, new Date('2026-08-02T00:00:00Z'));
      expect(validAbandonment.allowed).toBe(true);
      expect(validAbandonment.daysWaiting).toBe(32);
    });
  });

  describe('12. Milestone Pickup Notifications', () => {
    const baseParams = {
      businessName: 'Taller MAAT',
      customerName: 'Carlos López',
      brand: 'Apple',
      model: 'iPhone 13',
      folio: 'OS-000101',
      balanceDue: 450,
    };

    it('builds initial ready notice', () => {
      const msg = buildPickupNotificationMessage({ ...baseParams, milestone: 'INITIAL' });
      expect(msg).toContain('Folio: OS-000101');
      expect(msg).toContain('$450.00');
      expect(msg).toContain('30 días naturales');
    });

    it('builds urgent 25-day warning with abandonment clause', () => {
      const msg = buildPickupNotificationMessage({ ...baseParams, milestone: 'URGENT_25' });
      expect(msg).toContain('AVISO URGENTE');
      expect(msg).toContain('25 días listo');
      expect(msg).toContain('restan 5 días naturales');
      expect(msg).toContain('venta para recuperar costos de refacciones y almacenaje');
    });

    it('builds abandonment declaration notice at 30 days', () => {
      const msg = buildPickupNotificationMessage({ ...baseParams, milestone: 'ABANDONMENT_30' });
      expect(msg).toContain('NOTIFICACIÓN DE ABANDONO');
      expect(msg).toContain('vencido el plazo legal de 30 días');
      expect(msg).toContain('disposición del taller para su venta');
    });
  });

  describe('13. Legal Policies and Mandatory Terms Acceptance', () => {
    it('validates mandatory acceptance of terms', () => {
      expect(validateTermsAcceptance(true).valid).toBe(true);

      const invalid = validateTermsAcceptance(false);
      expect(invalid.valid).toBe(false);
      expect(invalid.error).toContain('Es obligatorio que el cliente acepte los Términos');
    });

    it('provides structured legal sections with 30-day abandonment and warranty details', () => {
      const sections = getLegalPolicySections();
      expect(sections.length).toBeGreaterThanOrEqual(6);

      const abandonmentSection = sections.find((s) => s.id === 'abandonment-clause');
      expect(abandonmentSection).toBeDefined();
      expect(abandonmentSection?.content.some((c) => c.includes('30 (treinta) días naturales'))).toBe(true);
      expect(abandonmentSection?.content.some((c) => c.includes('recuperación de refacciones'))).toBe(true);

      const warrantySection = sections.find((s) => s.id === 'warranty-policy');
      expect(warrantySection).toBeDefined();
      expect(warrantySection?.content.some((c) => c.includes('30 días naturales de garantía'))).toBe(true);
    });

    it('provides summary for receipts and PDF generation', () => {
      const summary = getLegalPolicySummary();
      expect(summary.warranty).toContain('30 días naturales');
      expect(summary.abandonment).toContain('Cláusula de Abandono (30 días)');
      expect(CURRENT_LEGAL_VERSION).toBe('2026.1');
    });
  });

  describe('14. Multi-Niche Service Items, Customer Signatures & Chat Notifications', () => {
    it('formats service item summary cleanly across various niches', () => {
      // Cellphone
      expect(
        formatServiceItemSummary({
          type: 'Smartphone',
          brand: 'Apple',
          model: 'iPhone 15 Pro',
          color: 'Titanio Natural',
        })
      ).toBe('Smartphone Apple iPhone 15 Pro (Titanio Natural)');

      // Bicycle
      expect(
        formatServiceItemSummary({
          type: 'Bicicleta de Montaña',
          brand: 'Trek',
          model: 'Marlin 7',
          color: 'Azul Mate',
        })
      ).toBe('Bicicleta de Montaña Trek Marlin 7 (Azul Mate)');

      // Appliance
      expect(
        formatServiceItemSummary({
          type: 'Lavadora',
          brand: 'Whirlpool',
          model: 'Xpert System 19kg',
          color: 'Blanco',
        })
      ).toBe('Lavadora Whirlpool Xpert System 19kg (Blanco)');

      // Watch
      expect(
        formatServiceItemSummary({
          type: 'Reloj Automático',
          brand: 'Seiko',
          model: '5 Sports',
        })
      ).toBe('Reloj Automático Seiko 5 Sports');

      // Empty or undefined item
      expect(formatServiceItemSummary(undefined)).toBe('Bien / Equipo en servicio');
    });

    it('validates customer digital touch signatures strictly and rejects SVG/HTML injection', () => {
      // Missing or empty
      expect(validateCustomerSignature('').valid).toBe(false);
      expect(validateCustomerSignature(null).valid).toBe(false);
      expect(validateCustomerSignature(undefined).valid).toBe(false);

      // Too short or arbitrary non-signature string >= 50 chars
      expect(validateCustomerSignature('short').valid).toBe(false);
      expect(validateCustomerSignature('a'.repeat(100)).valid).toBe(false);

      // Raw inline SVG and SVG data URIs MUST be rejected (stored XSS defense)
      const unsafeSvg =
        '<svg viewBox="0 0 500 200"><script>alert(1)</script><path d="M 10 80"/></svg>';
      expect(validateCustomerSignature(unsafeSvg).valid).toBe(false);
      expect(
        validateCustomerSignature('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=').valid
      ).toBe(false);

      // Oversized payloads rejected
      expect(
        validateCustomerSignature(`data:image/png;base64,${'A'.repeat(260_000)}`).valid
      ).toBe(false);

      // Valid base64 raster PNG data URI
      const validPngDataUri =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      expect(validateCustomerSignature(validPngDataUri).valid).toBe(true);

      // Valid bounded numeric stroke signature
      const validStroke = 'stroke:10.0,20.5;15.2,24.0;20.0,28.5;25.1,30.0;30.0,32.0';
      expect(validateCustomerSignature(validStroke).valid).toBe(true);
    });

    it('builds internal chat notification content for terms signing on new orders', () => {
      const content = buildServiceOrderChatContent({
        businessName: 'Taller MAAT Universal',
        customerName: 'Carlos Gómez',
        folio: 'OS-000456',
        itemSummary: 'Bicicleta Trek Marlin 7 (Azul)',
        status: 'RECIBIDO',
        totalQuoted: 850,
        amountPaid: 200,
        balanceDue: 650,
        termsAccepted: false,
        actionRequired: 'SIGN_TERMS',
      });

      expect(content.title).toContain('OS-000456');
      expect(content.body).toContain('Carlos Gómez');
      expect(content.body).toContain('Bicicleta Trek Marlin 7 (Azul)');
      expect(content.body).toContain('firma digitalmente');
      expect(content.body).toContain('30 días de resguardo');
      expect(content.callToAction).toBe('Firmar Nota de Remisión');
    });

    it('builds internal chat notification for ready order with pickup countdown', () => {
      const content = buildServiceOrderChatContent({
        businessName: 'Taller MAAT Universal',
        customerName: 'Laura Ramos',
        folio: 'OS-000789',
        itemSummary: 'Laptop Dell Inspiron 15',
        status: 'LISTO',
        totalQuoted: 1200,
        amountPaid: 1200,
        balanceDue: 0,
        termsAccepted: true,
        daysWaiting: 26,
        remainingDays: 4,
        milestone: 'URGENT_25',
      });

      expect(content.title).toContain('Aviso Urgente');
      expect(content.body).toContain('26 días listo');
      expect(content.body).toContain('4 días');
      expect(content.body).toContain('Totalmente liquidado');
    });
  });
});
