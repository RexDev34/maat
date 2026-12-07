import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

describe('Firestore & Storage Security Rules Verification', () => {
  const rulesPath = path.resolve(__dirname, '../../../firestore/firestore.rules');
  const storageRulesPath = path.resolve(__dirname, '../../../storage.rules');
  const rulesText = fs.readFileSync(rulesPath, 'utf-8');
  const storageRulesText = fs.readFileSync(storageRulesPath, 'utf-8');

  it('defines multi-tenant authentication and active membership helpers', () => {
    expect(rulesText).toContain('function isAuthenticated()');
    expect(rulesText).toContain('function isBusinessOwner(bid)');
    expect(rulesText).toContain('function isMember(bid)');
    expect(rulesText).toContain('function isStaff(bid)');
    expect(rulesText).toContain('function isAdminOrOwner(bid)');
    expect(rulesText).toContain('function isManagerOrAbove(bid)');
    expect(rulesText).toContain('function isConversationCustomer(bid, conversationId)');
  });

  it('prevents cross-tenant businessMembers privilege escalation and ADMIN->OWNER self-promotion', () => {
    expect(rulesText).toContain('match /businessMembers/{memberDocId}');
    expect(rulesText).toContain("memberDocId == data.businessId + '_' + data.userId");
    expect(rulesText).toContain('data.businessId == bid');
    expect(rulesText).toContain('data.userId == request.auth.uid');
    expect(rulesText).toContain('isBusinessOwner(request.resource.data.businessId)');
    expect(rulesText).toContain('request.resource.data.businessId == resource.data.businessId');
  });

  it('blocks direct client self-upgrade of subscription plans and server-managed fields on businesses', () => {
    expect(rulesText).toContain('match /businesses/{bid}');
    expect(rulesText).toContain("'stripeCustomerId'");
    expect(rulesText).toContain("'stripeSubscriptionId'");
    expect(rulesText).toContain("'plan'");
    expect(rulesText).toContain("'subscriptionStatus'");
    expect(rulesText).toContain("'ratingAverage'");
  });

  it('protects aiConfig/assistant against customer read/write and validates temperature bounds', () => {
    expect(rulesText).toContain('match /aiConfig/{configId}');
    expect(rulesText).toContain('allow read: if isSuperAdmin() || isStaff(bid);');
    expect(rulesText).toContain('request.resource.data.temperature >= 0');
    expect(rulesText).toContain('request.resource.data.temperature <= 1');
  });

  it('protects conversations against cross-customer and cross-business access and restricts customer updates to safe fields', () => {
    expect(rulesText).toContain('match /conversations/{conversationId}');
    expect(rulesText).toContain('resource.data.customerId == request.auth.uid');
    expect(rulesText).toContain('request.resource.data.controlMode == resource.data.controlMode');
    expect(rulesText).toContain('request.resource.data.controlVersion == resource.data.controlVersion');
    expect(rulesText).toContain('request.resource.data.assignedAdminId == resource.data.assignedAdminId');
    expect(rulesText).toMatch(/affectedKeys\(\)\.hasOnly\(\[\s*'lastMessage'/);
  });

  it('prevents clients from directly writing AI messages (senderType == AI) in messages subcollection', () => {
    expect(rulesText).toContain('match /messages/{messageId}');
    expect(rulesText).toContain("request.resource.data.senderType == 'CUSTOMER'");
    expect(rulesText).toContain("request.resource.data.senderType in ['ADMIN', 'SYSTEM']");
  });

  it('strictly isolates private administrator copilot sessions (adminSessions) and enforces ownership on updates', () => {
    expect(rulesText).toContain('match /adminSessions/{sessionId}');
    expect(rulesText).toContain('allow read: if isStaff(bid);');
    expect(rulesText).toContain('resource.data.adminId == request.auth.uid');
    expect(rulesText).toContain('request.resource.data.adminId == request.auth.uid');
  });

  it('restricts aiUsage writes exclusively to backend Cloud Functions (allow write: if false)', () => {
    expect(rulesText).toContain('match /aiUsage/{usageId}');
    expect(rulesText).toContain('allow write: if false;');
  });

  it('locks down invites against cross-tenant enumeration and publicTracking against collection listing', () => {
    expect(rulesText).toContain('match /invites/{inviteId}');
    expect(rulesText).not.toContain('allow read: if isAuthenticated();\n      allow create:');
    expect(rulesText).toContain('match /publicTracking/{token}');
    expect(rulesText).toContain('allow get: if true;');
    expect(rulesText).toContain('allow list: if false;');
  });

  it('keeps internal business products private (cost/margin protection) and secures reviews & serviceOrders', () => {
    expect(rulesText).toContain('match /products/{productId}');
    expect(rulesText).toContain('allow read: if isMember(bid);');
    expect(rulesText).not.toContain('allow read: if isMember(bid) || (resource.data.isActive == true);');

    expect(rulesText).toContain('match /reviews/{reviewId}');
    expect(rulesText).toContain("data.authorUid == request.auth.uid");
    expect(rulesText).toContain("data.isVerifiedCustomer == false");

    expect(rulesText).toContain('match /serviceOrders/{orderId}');
    expect(rulesText).toContain('allow delete: if isAdminOrOwner(bid);');
  });

  it('exposes canonical public discovery collections with read-only permissions and denies legacy duplicates', () => {
    expect(rulesText).toContain('match /publicProfiles/{slug}');
    expect(rulesText).toContain('match /publicCatalog/{bid}/{document=**}');
    expect(rulesText).not.toContain('match /publicDirectory/');
    expect(rulesText).not.toContain('match /marketplaceIndex/');
    expect(rulesText).not.toContain('match /slugIndex/');
  });

  it('enforces multi-tenant Firestore membership and safe MIME allowlists in Cloud Storage rules', () => {
    expect(storageRulesText).toContain('function isBusinessMember(businessId)');
    expect(storageRulesText).toContain('firestore.exists(/databases/(default)/documents/businessMembers/');
    expect(storageRulesText).toContain("image/(png|jpeg|jpg|webp|gif|avif)");
    expect(storageRulesText).not.toContain("text/.*");
    expect(storageRulesText).not.toContain("image/.*");
    expect(storageRulesText).toContain('match /businesses/{businessId}/receipts/{allPaths=**}');
  });
});
