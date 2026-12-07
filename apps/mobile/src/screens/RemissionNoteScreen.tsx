import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  StyleSheet,
  PanResponder,
  Modal,
  SafeAreaView,
  Alert,
} from 'react-native';
import { PublicOrderTracking, ServiceOrderStatus } from '../types/serviceOrder';
import { fetchOrderTracking, submitDigitalSignature } from '../services/serviceOrders';

interface RemissionNoteScreenProps {
  token: string;
  onBack?: () => void;
  onOpenChat?: () => void;
}

export function RemissionNoteScreen({ token, onBack, onOpenChat }: RemissionNoteScreenProps) {
  const [order, setOrder] = useState<PublicOrderTracking | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPoliciesModalOpen, setIsPoliciesModalOpen] = useState(false);

  // Signature Form State
  const [signerName, setSignerName] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [points, setPoints] = useState<Array<{ x: number; y: number }>>([]);
  const [submittingSign, setSubmittingSign] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchOrderTracking(token);
      setOrder(data);
      if (data.customerName && !signerName) {
        setSignerName(data.customerName);
      }
    } catch (err: any) {
      setError(err.message || 'No se pudo cargar la orden.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [token]);

  const MAX_SIGNATURE_POINTS = 1800;

  const appendClampedPoint = (rawX: number, rawY: number) => {
    if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return;
    const x = Math.max(0, Math.min(400, Number(rawX.toFixed(1))));
    const y = Math.max(0, Math.min(160, Number(rawY.toFixed(1))));
    setPoints((prev) => (prev.length >= MAX_SIGNATURE_POINTS ? prev : [...prev, { x, y }]));
  };

  // Touch Gesture Capture for Digital Signature
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        appendClampedPoint(locationX, locationY);
      },
      onPanResponderMove: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        appendClampedPoint(locationX, locationY);
      },
    })
  ).current;

  const handleClearSignature = () => {
    setPoints([]);
  };

  const handleSaveSignature = async () => {
    if (!termsAccepted) {
      Alert.alert(
        'Aceptación Requerida',
        'Debes aceptar los Términos de Servicio y la Política de Resguardo y Abandono a 30 días.'
      );
      return;
    }

    if (!signerName.trim()) {
      Alert.alert('Nombre requerido', 'Por favor ingresa tu nombre completo.');
      return;
    }

    if (points.length < 5) {
      Alert.alert('Firma requerida', 'Por favor traza tu firma con el dedo en el recuadro.');
      return;
    }

    setSubmittingSign(true);
    try {
      // Encode signature as safe bounded numeric stroke points (no raw inline SVG/HTML)
      const strokeSignature = `stroke:${points
        .slice(0, MAX_SIGNATURE_POINTS)
        .map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
        .join(';')}`;

      await submitDigitalSignature({
        token,
        signatureData: strokeSignature,
        signerName: signerName.trim().slice(0, 120),
        termsAccepted: true,
        termsVersion: '2026.1',
      });

      Alert.alert('¡Firmado con éxito!', 'Tu Nota de Remisión ha sido validada formalmente.');
      await loadData();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'No fue posible registrar tu firma.');
    } finally {
      setSubmittingSign(false);
    }
  };

  const getStatusColor = (status: ServiceOrderStatus) => {
    switch (status) {
      case 'RECIBIDO':
        return '#60a5fa';
      case 'EN_PROCESO':
        return '#fbbf24';
      case 'LISTO':
        return '#00f5b4';
      case 'ENTREGADO':
        return '#34d399';
      case 'CANCELADO':
      case 'ABANDONADO':
        return '#f87171';
    }
  };

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#00f5b4" />
        <Text style={styles.loadingText}>Cargando Nota de Remisión...</Text>
      </View>
    );
  }

  if (error || !order) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.errorTitle}>Orden No Disponible</Text>
        <Text style={styles.errorSub}>{error || 'El enlace no es válido o ha expirado.'}</Text>
        <TouchableOpacity style={styles.retryButton} onPress={loadData}>
          <Text style={styles.retryButtonText}>Reintentar</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const daysWaiting = order.daysWaitingPickup ?? 0;
  const remainingDays = Math.max(0, 30 - daysWaiting);
  const progressRatio = Math.min(1, daysWaiting / 30);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        {/* Header Bar */}
        <View style={styles.headerBar}>
          {onBack && (
            <TouchableOpacity onPress={onBack} style={styles.backButton}>
              <Text style={styles.backButtonText}>← Volver</Text>
            </TouchableOpacity>
          )}
          <Text style={styles.businessTitle}>{order.businessName || 'MAAT Servicio Técnico'}</Text>
          <View style={styles.folioBadge}>
            <Text style={styles.folioBadgeText}>{order.folio || 'NOTA OFICIAL'}</Text>
          </View>
        </View>

        {/* Item Title & Live Status */}
        <View style={styles.card}>
          <Text style={styles.customerLabel}>Cliente: {order.customerName}</Text>
          <Text style={styles.itemTitle}>
            {order.itemType ? `${order.itemType}: ` : ''}{order.brand} {order.model}
          </Text>

          {order.problemDescription ? (
            <Text style={styles.problemText}>
              <Text style={styles.boldLabel}>Falla reportada: </Text>
              {order.problemDescription}
            </Text>
          ) : null}

          {/* Status Badge */}
          <View style={[styles.statusHero, { borderColor: getStatusColor(order.status) + '60' }]}>
            <View style={[styles.statusDot, { backgroundColor: getStatusColor(order.status) }]} />
            <Text style={[styles.statusHeroTitle, { color: getStatusColor(order.status) }]}>
              {order.status === 'RECIBIDO' && 'Recibido en Taller'}
              {order.status === 'EN_PROCESO' && 'En Proceso de Reparación'}
              {order.status === 'LISTO' && 'Listo para Recoger en Mostrador'}
              {order.status === 'ENTREGADO' && 'Entregado al Cliente'}
              {order.status === 'CANCELADO' && 'Orden Cancelada'}
              {order.status === 'ABANDONADO' && 'En Abandono Legal para Venta'}
            </Text>
          </View>
        </View>

        {/* 30-Day Waiting Period Countdown (if LISTO) */}
        {order.status === 'LISTO' && (
          <View style={styles.countdownCard}>
            <View style={styles.countdownRow}>
              <Text style={styles.countdownTitle}>⏳ Plazo de 30 Días para Retiro</Text>
              <Text style={styles.countdownDays}>{remainingDays} días restantes</Text>
            </View>

            {/* Progress Bar */}
            <View style={styles.progressBarTrack}>
              <View
                style={[
                  styles.progressBarFill,
                  {
                    width: `${progressRatio * 100}%`,
                    backgroundColor: daysWaiting >= 30 ? '#ef4444' : daysWaiting >= 25 ? '#f59e0b' : '#00f5b4',
                  },
                ]}
              />
            </View>

            <Text style={styles.countdownDescription}>
              Cuentas con 30 días naturales de resguardo gratuito. Pasado este plazo, el objeto pasa a disposición y venta para recuperar refacciones y mano de obra.
            </Text>
          </View>
        )}

        {/* Financial Summary */}
        <View style={styles.financialCard}>
          <View style={styles.finCol}>
            <Text style={styles.finLabel}>Cotización</Text>
            <Text style={styles.finVal}>${order.totalQuoted?.toFixed(2) || '0.00'}</Text>
          </View>
          <View style={styles.finCol}>
            <Text style={styles.finLabel}>Anticipo</Text>
            <Text style={[styles.finVal, { color: '#34d399' }]}>${order.amountPaid?.toFixed(2) || '0.00'}</Text>
          </View>
          <View style={styles.finCol}>
            <Text style={styles.finLabel}>Saldo Pendiente</Text>
            <Text
              style={[
                styles.finVal,
                { color: (order.balanceDue ?? 0) > 0 ? '#fbbf24' : '#34d399', fontWeight: 'bold' },
              ]}
            >
              ${(order.balanceDue ?? 0).toFixed(2)}
            </Text>
          </View>
        </View>

        {/* DIGITAL SIGNATURE SECTION */}
        {!order.termsAccepted ? (
          <View style={styles.signatureCard}>
            <Text style={styles.signSectionTitle}>✍️ Firma Requerida del Cliente</Text>
            <Text style={styles.signSectionSub}>
              Para autorizar la reparación de tu bien, confirma tus datos y dibuja tu firma en el recuadro aceptando las políticas de servicio y resguardo.
            </Text>

            <Text style={styles.inputLabel}>Nombre completo de quien firma:</Text>
            <TextInput
              style={styles.textInput}
              value={signerName}
              onChangeText={setSignerName}
              maxLength={120}
              placeholder="Nombre y Apellidos"
              placeholderTextColor="#64748b"
            />

            <View style={styles.canvasHeader}>
              <Text style={styles.inputLabel}>Traza tu firma aquí:</Text>
              <TouchableOpacity onPress={handleClearSignature}>
                <Text style={styles.clearText}>Borrar trazo</Text>
              </TouchableOpacity>
            </View>

            {/* Drawing Surface */}
            <View style={styles.drawingPad} {...panResponder.panHandlers}>
              {points.map((p, i) => (
                <View
                  key={i}
                  style={[
                    styles.strokeDot,
                    { left: p.x - 2, top: p.y - 2 },
                  ]}
                />
              ))}
              {points.length === 0 && (
                <View style={styles.drawingPlaceholder}>
                  <Text style={styles.placeholderText}>Dibuja tu firma con el dedo</Text>
                </View>
              )}
            </View>

            {/* Terms checkbox */}
            <TouchableOpacity
              style={styles.checkboxRow}
              onPress={() => setTermsAccepted(!termsAccepted)}
              activeOpacity={0.8}
            >
              <View style={[styles.checkbox, termsAccepted && styles.checkboxActive]}>
                {termsAccepted && <Text style={styles.checkmark}>✓</Text>}
              </View>
              <Text style={styles.checkboxLabel}>
                Acepto los <Text style={styles.boldLabel}>Términos de Servicio</Text>, la{' '}
                <Text style={styles.boldLabel}>Garantía de 30 días</Text> y la{' '}
                <Text style={styles.accentLabel}>Cláusula de Abandono y Venta a 30 días</Text>.
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.policyLink}
              onPress={() => setIsPoliciesModalOpen(true)}
            >
              <Text style={styles.policyLinkText}>Ver póliza legal y cláusulas completas →</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.signSubmitButton,
                (submittingSign || points.length === 0 || !termsAccepted) && styles.disabledButton,
              ]}
              onPress={handleSaveSignature}
              disabled={submittingSign || points.length === 0 || !termsAccepted}
            >
              {submittingSign ? (
                <ActivityIndicator color="#000" />
              ) : (
                <Text style={styles.signSubmitText}>Firmar y Aceptar Nota de Remisión</Text>
              )}
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.signedSealCard}>
            <View style={styles.sealRow}>
              <Text style={styles.sealTitle}>✓ Nota Firmada Digitalmente</Text>
              <Text style={styles.sealVersion}>V. {order.termsVersion || '2026.1'}</Text>
            </View>
            <Text style={styles.sealText}>
              Aceptada por: <Text style={styles.boldWhite}>{order.signedByUserName || order.customerName}</Text>
            </Text>
            <TouchableOpacity onPress={() => setIsPoliciesModalOpen(true)}>
              <Text style={styles.policyLinkText}>Consultar términos y póliza firmada →</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Chat Callout */}
        {onOpenChat && (
          <TouchableOpacity style={styles.chatButton} onPress={onOpenChat}>
            <Text style={styles.chatButtonText}>💬 Abrir Chat con el Taller</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* Policies Modal */}
      <Modal visible={isPoliciesModalOpen} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Políticas de Servicio y Garantía</Text>
            <ScrollView style={styles.modalScroll}>
              <Text style={styles.modalSectionTitle}>1. Garantía (30 días)</Text>
              <Text style={styles.modalText}>
                Cuenta con 30 días naturales de garantía a partir de la entrega. Aplica únicamente contra defectos de refacciones instaladas y mano de obra efectuada. Se anula por caídas, humedad o manipulación externa.
              </Text>

              <Text style={styles.modalSectionTitle}>2. Resguardo y Abandono (30 días)</Text>
              <Text style={styles.modalText}>
                A partir de la notificación de "Listo", el cliente cuenta con 30 días naturales para liquidar y recoger. Transcurrido dicho plazo sin respuesta, el bien se considerará en abandono legal y podrá enajenarse para resarcir refacciones y gastos de custodia.
              </Text>
            </ScrollView>
            <TouchableOpacity
              style={styles.modalCloseButton}
              onPress={() => setIsPoliciesModalOpen(false)}
            >
              <Text style={styles.modalCloseText}>Entendido / Cerrar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#090d16' },
  container: { padding: 16, paddingBottom: 40 },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#090d16', padding: 20 },
  loadingText: { color: '#94a3b8', fontSize: 13, marginTop: 12 },
  errorTitle: { color: '#f87171', fontSize: 18, fontWeight: 'bold' },
  errorSub: { color: '#94a3b8', fontSize: 12, textAlign: 'center', marginTop: 6 },
  retryButton: { marginTop: 16, backgroundColor: '#1e293b', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12 },
  retryButtonText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  headerBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  backButton: { paddingVertical: 6, paddingHorizontal: 10 },
  backButtonText: { color: '#00f5b4', fontSize: 13, fontWeight: 'bold' },
  businessTitle: { color: '#94a3b8', fontSize: 12, fontWeight: 'bold' },
  folioBadge: { backgroundColor: 'rgba(0, 245, 180, 0.1)', borderColor: 'rgba(0, 245, 180, 0.3)', borderWidth: 1, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  folioBadgeText: { color: '#00f5b4', fontSize: 11, fontWeight: 'bold', fontFamily: 'monospace' },
  card: { backgroundColor: '#131b2e', borderRadius: 20, padding: 18, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.08)', marginBottom: 14 },
  customerLabel: { color: '#94a3b8', fontSize: 11, marginBottom: 4 },
  itemTitle: { color: '#f8fafc', fontSize: 20, fontWeight: 'bold', marginBottom: 8 },
  problemText: { color: '#cbd5e1', fontSize: 12, lineHeight: 18, marginBottom: 12 },
  boldLabel: { fontWeight: 'bold', color: '#f8fafc' },
  statusHero: { padding: 12, borderRadius: 14, borderWidth: 1, backgroundColor: 'rgba(255, 255, 255, 0.03)', flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusHeroTitle: { fontSize: 13, fontWeight: 'bold' },
  countdownCard: { backgroundColor: 'rgba(245, 158, 11, 0.08)', borderWidth: 1, borderColor: 'rgba(245, 158, 11, 0.25)', borderRadius: 18, padding: 16, marginBottom: 14 },
  countdownRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  countdownTitle: { color: '#fde68a', fontSize: 13, fontWeight: 'bold' },
  countdownDays: { color: '#fbbf24', fontSize: 12, fontWeight: 'bold', fontFamily: 'monospace' },
  progressBarTrack: { height: 6, backgroundColor: 'rgba(255, 255, 255, 0.1)', borderRadius: 3, overflow: 'hidden', marginBottom: 10 },
  progressBarFill: { height: '100%', borderRadius: 3 },
  countdownDescription: { color: '#cbd5e1', fontSize: 11, lineHeight: 16 },
  financialCard: { backgroundColor: '#131b2e', borderRadius: 18, padding: 16, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.08)', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14 },
  finCol: { alignItems: 'center' },
  finLabel: { color: '#94a3b8', fontSize: 10, marginBottom: 4 },
  finVal: { color: '#f8fafc', fontSize: 14, fontWeight: '600', fontFamily: 'monospace' },
  signatureCard: { backgroundColor: '#131b2e', borderRadius: 20, padding: 18, borderWidth: 1, borderColor: 'rgba(0, 245, 180, 0.3)', marginBottom: 14 },
  signSectionTitle: { color: '#00f5b4', fontSize: 15, fontWeight: 'bold', marginBottom: 4 },
  signSectionSub: { color: '#94a3b8', fontSize: 11, lineHeight: 16, marginBottom: 14 },
  inputLabel: { color: '#cbd5e1', fontSize: 11, fontWeight: '600', marginBottom: 6 },
  textInput: { backgroundColor: '#090d16', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.15)', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, color: '#f8fafc', fontSize: 13, marginBottom: 14 },
  canvasHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  clearText: { color: '#f87171', fontSize: 11 },
  drawingPad: { height: 160, backgroundColor: '#05070d', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.15)', borderRadius: 16, overflow: 'hidden', position: 'relative', marginBottom: 14 },
  strokeDot: { position: 'absolute', width: 4, height: 4, borderRadius: 2, backgroundColor: '#00f5b4' },
  drawingPlaceholder: { position: 'absolute', inset: 0, justifyContent: 'center', alignItems: 'center' },
  placeholderText: { color: '#475569', fontSize: 12 },
  checkboxRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 12 },
  checkbox: { width: 18, height: 18, borderRadius: 5, borderWidth: 1, borderColor: '#64748b', justifyContent: 'center', alignItems: 'center', marginTop: 2 },
  checkboxActive: { backgroundColor: '#00f5b4', borderColor: '#00f5b4' },
  checkmark: { color: '#000', fontSize: 12, fontWeight: 'bold' },
  checkboxLabel: { flex: 1, color: '#cbd5e1', fontSize: 11, lineHeight: 16 },
  accentLabel: { color: '#fde68a', fontWeight: 'bold' },
  policyLink: { marginBottom: 16 },
  policyLinkText: { color: '#00f5b4', fontSize: 11, fontWeight: '600' },
  signSubmitButton: { backgroundColor: '#00f5b4', paddingVertical: 13, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  disabledButton: { opacity: 0.4 },
  signSubmitText: { color: '#000', fontSize: 13, fontWeight: 'bold' },
  signedSealCard: { backgroundColor: 'rgba(52, 211, 153, 0.08)', borderWidth: 1, borderColor: 'rgba(52, 211, 153, 0.3)', borderRadius: 18, padding: 16, marginBottom: 14 },
  sealRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  sealTitle: { color: '#34d399', fontSize: 13, fontWeight: 'bold' },
  sealVersion: { color: '#94a3b8', fontSize: 10, fontFamily: 'monospace' },
  sealText: { color: '#cbd5e1', fontSize: 12, marginBottom: 8 },
  boldWhite: { color: '#fff', fontWeight: 'bold' },
  chatButton: { backgroundColor: 'rgba(255, 255, 255, 0.05)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.12)', paddingVertical: 12, borderRadius: 14, alignItems: 'center' },
  chatButtonText: { color: '#f8fafc', fontSize: 12, fontWeight: '600' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.75)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#131b2e', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '80%' },
  modalTitle: { color: '#f8fafc', fontSize: 16, fontWeight: 'bold', marginBottom: 12 },
  modalScroll: { marginBottom: 16 },
  modalSectionTitle: { color: '#00f5b4', fontSize: 13, fontWeight: 'bold', marginTop: 10, marginBottom: 4 },
  modalText: { color: '#cbd5e1', fontSize: 12, lineHeight: 18 },
  modalCloseButton: { backgroundColor: '#1e293b', paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  modalCloseText: { color: '#fff', fontSize: 13, fontWeight: 'bold' },
});
