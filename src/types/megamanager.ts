export type AccountStatus =
  | 'ACTIVE'
  | 'PENDING_VERIFICATION'
  | 'PENDING_APPROVAL'
  | 'SUSPENDED'
  | 'DISABLED'
  | 'FAILED';

export type VerificationStatus =
  | 'VERIFIED_MANUAL'
  | 'PENDING_CONFIRMATION'
  | 'UNVERIFIED'
  | 'REJECTED';

export type AvailabilityStatus = 'AVAILABLE' | 'PAUSED' | 'RESTRICTED';

export type EnvironmentMode = 'demo_sandbox' | 'production';

export type UserRole = 'super_admin' | 'subscriber' | 'admin' | 'reviewer';

export interface UserProfile {
  id?: string;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdvertiserAccount {
  id: string;
  ownerId: string;
  accountCode: string;
  advertiserName: string;
  businessIdentifier: string;
  email: string;
  status: AccountStatus;
  verificationStatus: VerificationStatus;
  availabilityStatus: AvailabilityStatus;
  primaryState: string;
  primaryCity: string;
  targetZip: string;
  environment: EnvironmentMode;
  tokenBalance?: number;
  profileTokenPrefix?: string;
  age?: number | null;
  mobileNumber?: string;
  profilePhotoUrl?: string;
  notes?: string;
  lastSyncedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmailConnection {
  id: string;
  ownerId: string;
  email: string;
  provider: 'google_gmail_oauth';
  connectionHealth: 'HEALTHY' | 'TOKEN_EXPIRED' | 'DISCONNECTED' | 'NEEDS_REAUTH';
  verificationStatus: 'CONFIRMED' | 'PENDING' | 'UNCONFIRMED';
  confirmationMessageCount: number;
  lastCheckedAt?: string;
  environment: EnvironmentMode;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
  isConfirmationCandidate: boolean;
}

export type AdCategory =
  | 'WOMEN SEEK MEN'
  | 'MEN SEEK WOMEN'
  | 'COUPLES'
  | 'TRANS'
  | 'MASSAGE_WELLNESS';

export type AdStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED_READY'
  | 'MANUAL_PUBLISH_REQUIRED'
  | 'PUBLISHED_CONFIRMED'
  | 'PAUSED'
  | 'REJECTED';

export interface Advertisement {
  id: string;
  ownerId: string;
  title: string;
  category: AdCategory;
  description: string;
  accountId: string;
  accountCode: string;
  targetState: string;
  targetCity: string;
  targetZip: string;
  imageUrls: string[];
  status: AdStatus;
  publishMode: 'MANUAL_HANDOFF' | 'AUTHORIZED_INTEGRATION';
  confirmationRef?: string;
  environment: EnvironmentMode;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdvertisementTemplate {
  id: string;
  ownerId: string;
  name: string;
  category: AdCategory;
  titleTemplate: string;
  descriptionTemplate: string;
  defaultState: string;
  defaultCity: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdvertisementLocation {
  id: string;
  ownerId: string;
  campaignName: string;
  adId: string;
  accountId: string;
  stateCode: string;
  stateName: string;
  city: string;
  zipCode: string;
  lat: number;
  lng: number;
  status: 'ACTIVE' | 'SCHEDULED' | 'PAUSED';
  environment: EnvironmentMode;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AutomationTaskType =
  | 'ACCOUNT_SYNC'
  | 'GMAIL_CONFIRMATION_SCAN'
  | 'DRAFT_PREP'
  | 'APPROVAL_DISPATCH'
  | 'RETRY_RECOVERY'
  | 'VERIFICATION_SYNC'
  | 'VERIFICATION_REMINDER';

export type AutomationTaskStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'AWAITING_APPROVAL'
  | 'COMPLETED'
  | 'FAILED'
  | 'PAUSED';

export interface AutomationTask {
  id: string;
  ownerId: string;
  name: string;
  taskType: AutomationTaskType;
  targetId: string;
  status: AutomationTaskStatus;
  scheduleCron?: string;
  retryCount: number;
  maxRetries: number;
  lastError?: string;
  requiresManualApproval: boolean;
  environment: EnvironmentMode;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AutomationLog {
  id: string;
  ownerId: string;
  taskId: string;
  taskName: string;
  taskType: string;
  level: 'INFO' | 'WARN' | 'ERROR' | 'SUCCESS';
  message: string;
  environment: EnvironmentMode;
  createdAt?: unknown;
}

export interface IntegrationCredential {
  id: string;
  ownerId: string;
  label: string;
  tokenKind: 'OFFICIAL_API_CREDENTIAL' | 'INTERNAL_APP_TOKEN';
  provider: 'GMAIL_OAUTH' | 'GOOGLE_MAPS' | 'GEMINI_SERVER' | 'MEGAMANAGER_INTERNAL';
  tokenPrefix: string;
  tokenHash: string;
  status: 'ACTIVE' | 'ROTATED' | 'REVOKED' | 'EXPIRED';
  health: 'HEALTHY' | 'DEGRADED' | 'REVOKED';
  scopes: string[];
  expiresAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ApprovalRequest {
  id: string;
  ownerId: string;
  requestType: 'PUBLISH_AD' | 'ACCOUNT_ACTIVATION' | 'BULK_CSV_IMPORT';
  targetId: string;
  targetTitle: string;
  accountCode: string;
  requestedByEmail: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewerEmail?: string;
  reviewNotes?: string;
  confirmationEvidence?: string;
  environment: EnvironmentMode;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  ownerId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  createdAt?: unknown;
}

export interface NotificationItem {
  id: string;
  ownerId: string;
  title: string;
  message: string;
  severity: 'info' | 'success' | 'warning' | 'error';
  read: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type VerificationType = 'PHONE' | 'AGE_18' | 'AGESMART_EU' | 'IDENTITY' | 'KYC';

export type IntegrationCategory = 'SMS_OTP' | 'AGE_VERIFICATION' | 'IDENTITY' | 'KYC';

export type IntegrationConnectionStatus =
  | 'NOT_CONFIGURED'
  | 'DISABLED'
  | 'CONNECTED'
  | 'CONNECTION_FAILED'
  | 'CONFIGURATION_REQUIRED';

export type IntegrationConfigurationStatus = 'NOT_CONFIGURED' | 'PARTIAL' | 'CONFIGURED';

export interface IntegrationOverviewItem {
  category: IntegrationCategory;
  title: string;
  providerName: string;
  enabled: boolean;
  configured: boolean;
  connectionStatus: IntegrationConnectionStatus;
  configurationStatus: IntegrationConfigurationStatus;
  lastConnectionCheck: string | null;
  lastCheckMessage: string;
  missingEnvVars: string[];
  optionalEnvVars: string[];
  instructions: string[];
  officialPortalUrl?: string;
}

export interface IntegrationsOverviewResponse {
  integrations: IntegrationOverviewItem[];
  checkedAt: string;
  optionalNotice: string;
}

export type VerificationRecordStatus =
  | 'NOT_CONFIGURED'
  | 'CONFIGURATION_REQUIRED'
  | 'PENDING'
  | 'COMPLETED'
  | 'APPROVED'
  | 'FAILED'
  | 'REJECTED'
  | 'EXPIRED';

export interface VerificationRecord {
  id: string;
  ownerId: string;
  accountId: string;
  accountCode: string;
  verificationType: VerificationType;
  providerName: string;
  providerRefId?: string;
  phoneMasked?: string;
  ageConfirmed18Plus: boolean;
  isDemoSimulated?: boolean;
  kycDecisionNotes?: string;
  reviewerEmail?: string;
  status: VerificationRecordStatus;
  expiresAt?: string;
  verifiedAt?: string;
  lastCheckedAt?: string;
  environment: EnvironmentMode;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VerificationProviderStatusItem {
  channel: VerificationType;
  integrationCategory: IntegrationCategory;
  providerName: string;
  enabled: boolean;
  configured: boolean;
  status: IntegrationConnectionStatus;
  configurationStatus: IntegrationConfigurationStatus;
  lastConnectionCheck: string | null;
  missingEnvVars: string[];
  officialPortalUrl?: string;
  notes: string;
}

export interface VerificationProvidersResponse {
  providers: VerificationProviderStatusItem[];
  checkedAt: string;
}

export type NavSection =
  | 'accounts'
  | 'verifications'
  | 'integrations'
  | 'emails'
  | 'advertisements'
  | 'campaigns'
  | 'locations'
  | 'automation'
  | 'tokens'
  | 'logs'
  | 'reports'
  | 'backend_db'
  | 'settings';

export interface SiteMetrics {
  totalVisitors: number;
  totalViews: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

