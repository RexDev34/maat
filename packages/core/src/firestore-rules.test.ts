import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

describe('Firestore Security Rules Verification (firestore/firestore.rules)', () => {
  const rulesPath = path.resolve(__dirname, '../../../firestore/firestore.rules');
  const rulesText = fs.readFileSync(rulesPath, 'utf-8');

  it('defines multi-tenant authentication and active membership helpers', () => {
    expect(rulesText).toContain('function isAuthenticated()');
    expect(rulesText).toContain('function isBusinessOwner(bid)');
    expect(rulesText).toContain('function isMember(bid)');
    expect(rulesText).toContain('function isStaff(bid)');
    expect(rulesText).toContain('function isAdminOrOwner(bid)');
    expect(rulesText).toContain('function isManagerOrAbove(bid)');
    expect(rulesText).toContain('function isConversationCustomer(bid, conversationId)');
  });

  it('protects aiConfig/assistant against customer read/write and validates temperature bounds', () => {
    expect(rulesText).toContain('match /aiConfig/{configId}');
    expect(rulesText).toContain('allow read: if isStaff(bid);');
    expect(rulesText).toContain('request.resource.data.temperature >= 0');
    expect(rulesText).toContain('request.resource.data.temperature <= 1');
  });

  it('protects conversations against cross-customer and cross-business access and forbids customer controlMode/controlVersion tampering', () => {
    expect(rulesText).toContain('match /conversations/{conversationId}');
    expect(rulesText).toContain('resource.data.customerId == request.auth.uid');
    expect(rulesText).toContain('request.resource.data.controlMode == resource.data.controlMode');
    expect(rulesText).toContain('request.resource.data.controlVersion == resource.data.controlVersion');
    expect(rulesText).toContain('request.resource.data.assignedAdminId == resource.data.assignedAdminId');
  });

  it('prevents clients from directly writing AI messages (senderType == AI) in messages subcollection', () => {
    expect(rulesText).toContain('match /messages/{messageId}');
    expect(rulesText).toContain("request.resource.data.senderType == 'CUSTOMER'");
    expect(rulesText).toContain("request.resource.data.senderType in ['ADMIN', 'SYSTEM']");
  });

  it('strictly isolates private administrator copilot sessions (adminSessions) from customers', () => {
    expect(rulesText).toContain('match /adminSessions/{sessionId}');
    expect(rulesText).toContain('allow read: if isStaff(bid);');
    expect(rulesText).toContain('request.resource.data.adminId == request.auth.uid');
  });

  it('restricts aiUsage writes exclusively to backend Cloud Functions (allow write: if false)', () => {
    expect(rulesText).toContain('match /aiUsage/{usageId}');
    expect(rulesText).toContain('allow write: if false;');
  });

  it('protects canonical businessMembers, supportAssignments, and user deviceTokens', () => {
    expect(rulesText).toContain('match /businessMembers/{memberDocId}');
    expect(rulesText).toContain('match /supportAssignments/{assignmentId}');
    expect(rulesText).toContain('match /deviceTokens/{tokenId}');
  });
});
