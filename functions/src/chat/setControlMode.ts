import { onCall } from "firebase-functions/v2/https";
import {
  AIConversation,
  ControlMode,
  SetControlModeRequest,
  SetControlModeResponse,
} from "../shared/types";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { db, paths } from "../shared/firestore";
import { recordAIUsageMetrics } from "../shared/usage";
import {
  verifyBusinessMember,
  writeAuditEvent,
} from "../security/authorization";
import { requireNonEmptyString } from "../security/validation";
import {
  invalidArgumentError,
  notFoundError,
} from "../shared/errors";

export const setControlMode = onCall(
  CALLABLE_OPTIONS,
  async (request): Promise<SetControlModeResponse> => {
    const data = (request.data || {}) as SetControlModeRequest;
    const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
    const conversationId = requireNonEmptyString(data.conversationId, "conversationId", 128);
    const targetMode = data.targetControlMode as ControlMode;

    if (!["AI_ACTIVE", "HUMAN_ACTIVE", "AI_ASSISTED"].includes(targetMode)) {
      invalidArgumentError(`Modo de control invalido: ${targetMode}`);
    }

    const member = await verifyBusinessMember(request, businessId);
    const convRef = paths.conversation(businessId, conversationId);

    let transitionedToHuman = false;
    const result = await db.runTransaction(async (tx): Promise<SetControlModeResponse> => {
      const convSnap = await tx.get(convRef);
      if (!convSnap.exists) {
        notFoundError("La conversacion no existe.");
      }

      const conv = convSnap.data() as AIConversation;
      const previousControlMode = conv.controlMode;
      // Always increment controlVersion whenever control mode is changed or confirmed by an admin
      const nextControlVersion = conv.controlVersion + 1;
      const now = new Date();

      if (previousControlMode !== "HUMAN_ACTIVE" && targetMode === "HUMAN_ACTIVE") {
        transitionedToHuman = true;
      }

      const assignedAdminId =
        targetMode === "HUMAN_ACTIVE"
          ? conv.assignedAdminId || member.uid
          : conv.assignedAdminId;
      const assignedAdminName =
        targetMode === "HUMAN_ACTIVE"
          ? conv.assignedAdminName || member.name || "Administrador"
          : conv.assignedAdminName;

      const updates: Record<string, unknown> = {
        controlMode: targetMode,
        controlVersion: nextControlVersion,
        assignedAdminId,
        assignedAdminName,
        updatedAt: now,
      };

      if (targetMode === "HUMAN_ACTIVE") {
        updates.pendingSuggestion = null;
      }

      tx.update(convRef, updates);

      const modeLabels: Record<ControlMode, string> = {
        AI_ACTIVE: "Asistente IA automatico activado",
        HUMAN_ACTIVE: `Control humano tomado por ${member.name || "Administrador"}`,
        AI_ASSISTED: `Modo IA asistida activado por ${member.name || "Administrador"}`,
      };

      const sysMsgId = `msg_ctrl_${nextControlVersion}_${Date.now()}`;
      const sysMsgRef = paths.messages(businessId, conversationId).doc(sysMsgId);
      tx.set(sysMsgRef, {
        id: sysMsgId,
        conversationId,
        businessId,
        senderId: member.uid,
        senderName: member.name || "Administrador",
        senderType: "SYSTEM",
        content: data.reason
          ? `${modeLabels[targetMode]} (${data.reason})`
          : modeLabels[targetMode],
        contentType: "system_event",
        createdAt: now,
        status: "sent",
        metadata: {
          controlVersion: nextControlVersion,
        },
        replyTo: null,
        requestId: sysMsgId,
      });

      return {
        conversationId,
        previousControlMode,
        controlMode: targetMode,
        controlVersion: nextControlVersion,
        assignedAdminId,
      };
    });

    await Promise.all([
      transitionedToHuman
        ? recordAIUsageMetrics({ businessId, humanTakeoverCount: 1 })
        : Promise.resolve(),
      writeAuditEvent({
        businessId,
        actorUid: member.uid,
        actorType: "ADMIN",
        action: "CONTROL_MODE_CHANGED",
        conversationId,
        metadata: {
          previousControlMode: result.previousControlMode,
          newControlMode: result.controlMode,
          controlVersion: result.controlVersion,
          reason: data.reason || null,
        },
      }),
    ]);

    return result;
  }
);
