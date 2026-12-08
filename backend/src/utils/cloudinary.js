import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { URLSearchParams } from 'url';
import { ApiError } from './ApiError.js';

export const ALLOWED_MEDIA_FOLDERS = ['avatars', 'students', 'teachers', 'staff', 'branding', 'documents', 'homework', 'social'];

export const ALLOWED_PRIVATE_DOCUMENT_TYPES = [
  'registration_cert',
  'affiliation_cert',
  'authorization_letter',
  'agreement',
];

export const ALLOWED_ADMISSION_DOCUMENT_TYPES = [
  'birth_certificate',
  'transfer_certificate',
  'report_card',
  'passport_photo',
  'address_proof',
  'cbse_tc_countersigned',
  'migration_certificate',
  'character_certificate',
  'medical_fitness',
  'caste_certificate',
  'vaccination_record',
  'ews_income_certificate',
  'disability_certificate',
  'relocation_proof',
  'age_declaration',
];

export const ALLOWED_PRIVATE_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
];

export const MAX_PRIVATE_DOCUMENT_BYTES = 6 * 1024 * 1024;
export const DEFAULT_SIGNED_URL_TTL_SECONDS = 120;

const PRIVATE_DOCS_DIR = path.resolve(process.cwd(), 'private_storage', 'documents');
const PUBLIC_MEDIA_DIR = path.resolve(process.cwd(), 'private_storage', 'public_media');
const PROHIBITED_PERSONAL_ID_RE = /(aadhaar|aadhar|uidai|voter[\s_-]?id|\bpassport\b(?![\s_-]?photo))/i;

export const isCloudinaryConfigured = (env = process.env) =>
  Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);

export const assertCloudinaryRequiredInProduction = (env = process.env) => {
  if (env.NODE_ENV === 'production' && !isCloudinaryConfigured(env)) {
    throw new ApiError(500, 'Cloudinary storage is required in production');
  }
};

export const assertAllowedPrivateDocument = ({
  scopeType = 'school',
  documentType,
  originalFilename = '',
  notes = '',
}) => {
  const allowedList =
    scopeType === 'admission_application'
      ? ALLOWED_ADMISSION_DOCUMENT_TYPES
      : ALLOWED_PRIVATE_DOCUMENT_TYPES;
  if (!allowedList.includes(documentType)) {
    throw new ApiError(
      400,
      `Unsupported document type "${documentType}" for scope "${scopeType}".`
    );
  }
  if (
    PROHIBITED_PERSONAL_ID_RE.test(String(originalFilename || '')) ||
    PROHIBITED_PERSONAL_ID_RE.test(String(notes || ''))
  ) {
    throw new ApiError(
      400,
      'Personal identity documents such as Aadhaar must not be collected or stored.'
    );
  }
};

export const createCloudinaryUploadSignature = ({
  schoolId,
  folder = 'documents',
  timestamp = Math.floor(Date.now() / 1000),
}) => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!cloudName || !apiKey || !apiSecret) {
    throw new ApiError(500, 'Cloudinary credentials are not configured');
  }

  if (!ALLOWED_MEDIA_FOLDERS.includes(folder)) {
    throw new ApiError(400, 'Unsupported upload folder');
  }

  const scopedFolder = `chh-sms/school-${schoolId}/${folder}`;
  // Cloudinary signs sorted key=value pairs concatenated with & followed by apiSecret
  const paramsToSign = `folder=${scopedFolder}&timestamp=${timestamp}`;
  const signature = crypto
    .createHash('sha1')
    .update(`${paramsToSign}${apiSecret}`)
    .digest('hex');

  return {
    cloudName,
    apiKey,
    timestamp,
    folder: scopedFolder,
    signature,
    uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`,
  };
};

export const createPrivateDocumentUploadSignature = ({
  scopeType,
  scopeId,
  documentType,
  timestamp = Math.floor(Date.now() / 1000),
}) => {
  assertAllowedPrivateDocument({ scopeType, documentType });
  if (!['application', 'school', 'admission_application'].includes(scopeType)) {
    throw new ApiError(400, 'Invalid document scopeType');
  }

  if (!isCloudinaryConfigured()) {
    assertCloudinaryRequiredInProduction();
    return {
      mode: 'local_private',
      scopeType,
      scopeId,
      documentType,
      uploadEndpoint: '/api/v1/platform/documents/upload',
      maxBytes: MAX_PRIVATE_DOCUMENT_BYTES,
      allowedMimeTypes: ALLOWED_PRIVATE_MIME_TYPES,
    };
  }

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  const scopedFolder = `chh-sms/private/${scopeType}-${scopeId}/${documentType}`;
  const paramsToSign = `folder=${scopedFolder}&timestamp=${timestamp}&type=authenticated`;
  const signature = crypto
    .createHash('sha1')
    .update(`${paramsToSign}${apiSecret}`)
    .digest('hex');

  return {
    mode: 'cloudinary_private',
    cloudName,
    apiKey,
    timestamp,
    folder: scopedFolder,
    type: 'authenticated',
    signature,
    uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`,
  };
};

const safeFileExtension = (mimeType, originalFilename) => {
  const fromMime = {
    'application/pdf': '.pdf',
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/webp': '.webp',
  }[mimeType];
  if (fromMime) return fromMime;
  const ext = path.extname(String(originalFilename || '')).toLowerCase();
  return ['.pdf', '.png', '.jpg', '.jpeg', '.webp'].includes(ext) ? ext : '.bin';
};

export const saveLocalPrivateDocumentBuffer = async ({
  scopeType,
  scopeId,
  documentType,
  originalFilename,
  mimeType,
  buffer,
}) => {
  if (process.env.NODE_ENV === 'production') {
    throw new ApiError(403, 'Local disk storage is disabled in production; uploads must use Cloudinary');
  }
  assertAllowedPrivateDocument({ scopeType, documentType, originalFilename });

  if (!['application', 'school', 'admission_application'].includes(scopeType)) {
    throw new ApiError(400, 'Invalid document scope');
  }
  if (!ALLOWED_PRIVATE_MIME_TYPES.includes(mimeType)) {
    throw new ApiError(400, 'Only PDF, PNG, JPEG, or WebP files are allowed');
  }
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new ApiError(400, 'Uploaded document file is empty');
  }
  if (buffer.length > MAX_PRIVATE_DOCUMENT_BYTES) {
    throw new ApiError(413, 'Private document must be 6 MB or smaller');
  }

  const folderName = `${scopeType}-${Number(scopeId)}`;
  const targetDir = path.resolve(PRIVATE_DOCS_DIR, folderName);
  if (!targetDir.startsWith(`${PRIVATE_DOCS_DIR}${path.sep}`)) {
    throw new ApiError(400, 'Invalid document storage directory');
  }

  await fs.promises.mkdir(targetDir, { recursive: true });
  const ext = safeFileExtension(mimeType, originalFilename);
  const randomName = `${documentType}-${Date.now()}-${crypto.randomBytes(12).toString('hex')}${ext}`;
  const fullPath = path.resolve(targetDir, randomName);
  if (!fullPath.startsWith(`${PRIVATE_DOCS_DIR}${path.sep}`)) {
    throw new ApiError(400, 'Invalid document storage path');
  }

  await fs.promises.writeFile(fullPath, buffer, { mode: 0o600 });

  return {
    storageProvider: 'local_private',
    storageKey: `${folderName}/${randomName}`,
    resourceType: mimeType === 'application/pdf' ? 'raw' : 'image',
    fileSizeBytes: buffer.length,
  };
};

export const resolveLocalPrivateDocumentPath = (storageKey) => {
  const resolved = path.resolve(PRIVATE_DOCS_DIR, String(storageKey || ''));
  if (!resolved.startsWith(`${PRIVATE_DOCS_DIR}${path.sep}`)) {
    throw new ApiError(403, 'Invalid private document key');
  }
  return resolved;
};

const getSigningSecret = (env = process.env) => {
  const secret = env.PLATFORM_JWT_SECRET || env.JWT_ACCESS_SECRET;
  if (!secret) {
    throw new ApiError(500, 'Platform signing secret missing');
  }
  return secret;
};

export const signLocalPrivateDocumentToken = ({
  documentId,
  storageKey,
  expiresAtUnix,
  env = process.env,
}) => {
  const payload = `${documentId}:${storageKey}:${expiresAtUnix}`;
  return crypto.createHmac('sha256', getSigningSecret(env)).update(payload).digest('hex');
};

export const verifyLocalPrivateDocumentToken = ({
  documentId,
  storageKey,
  expiresAtUnix,
  signature,
  nowUnix = Math.floor(Date.now() / 1000),
  env = process.env,
}) => {
  const expNum = Number(expiresAtUnix);
  if (!Number.isInteger(expNum) || expNum < nowUnix || !signature) {
    return false;
  }
  const expected = signLocalPrivateDocumentToken({
    documentId,
    storageKey,
    expiresAtUnix: expNum,
    env,
  });
  const sigBuf = Buffer.from(String(signature), 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expBuf);
};

export const createShortLivedPrivateDocumentUrl = ({
  documentId,
  storageProvider,
  storageKey,
  resourceType = 'raw',
  ttlSeconds = DEFAULT_SIGNED_URL_TTL_SECONDS,
  localFileRoutePrefix = '/api/v1/platform/documents',
}) => {
  const safeTtl = Math.min(300, Math.max(30, Number(ttlSeconds) || DEFAULT_SIGNED_URL_TTL_SECONDS));
  const nowUnix = Math.floor(Date.now() / 1000);
  const expiresAtUnix = nowUnix + safeTtl;
  const expiresAt = new Date(expiresAtUnix * 1000).toISOString();

  if (storageProvider === 'cloudinary_private') {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !apiSecret) {
      throw new ApiError(500, 'Cloudinary credentials are not configured');
    }
    const safeResource = ['image', 'raw', 'video'].includes(resourceType) ? resourceType : 'raw';
    const paramsToSign = `expires_at=${expiresAtUnix}&public_id=${storageKey}&timestamp=${nowUnix}&type=authenticated`;
    const signature = crypto
      .createHash('sha1')
      .update(`${paramsToSign}${apiSecret}`)
      .digest('hex');
    const qs = new URLSearchParams({
      public_id: storageKey,
      type: 'authenticated',
      timestamp: String(nowUnix),
      expires_at: String(expiresAtUnix),
      api_key: apiKey,
      signature,
    });
    return {
      url: `https://api.cloudinary.com/v1_1/${cloudName}/${safeResource}/download?${qs.toString()}`,
      expiresAt,
      ttlSeconds: safeTtl,
      storageProvider,
    };
  }

  const sig = signLocalPrivateDocumentToken({
    documentId,
    storageKey,
    expiresAtUnix,
  });

  return {
    url: `${localFileRoutePrefix}/${documentId}/file?exp=${expiresAtUnix}&sig=${sig}`,
    expiresAt,
    ttlSeconds: safeTtl,
    storageProvider,
  };
};

export const saveLocalPublicMediaBuffer = async ({
  schoolId,
  folder = 'students',
  originalFilename = 'upload.png',
  mimeType,
  buffer,
}) => {
  if (process.env.NODE_ENV === 'production') {
    throw new ApiError(403, 'Local disk storage is disabled in production; uploads must use Cloudinary');
  }
  if (!ALLOWED_MEDIA_FOLDERS.includes(folder)) {
    throw new ApiError(400, 'Unsupported upload folder');
  }
  const allowedImageMimes = ['image/png', 'image/jpeg', 'image/webp'];
  if (!allowedImageMimes.includes(mimeType)) {
    throw new ApiError(400, 'Only PNG, JPEG, or WebP images are supported');
  }
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new ApiError(400, 'Uploaded file is empty');
  }
  if (buffer.length > MAX_PRIVATE_DOCUMENT_BYTES) {
    throw new ApiError(413, 'Image file must be 6 MB or smaller');
  }

  const schoolDir = path.resolve(PUBLIC_MEDIA_DIR, `school-${Number(schoolId)}`, folder);
  if (!schoolDir.startsWith(`${PUBLIC_MEDIA_DIR}${path.sep}`)) {
    throw new ApiError(400, 'Invalid media directory');
  }
  await fs.promises.mkdir(schoolDir, { recursive: true });
  const ext = safeFileExtension(mimeType, originalFilename);
  const fileKey = `${Date.now()}-${crypto.randomBytes(10).toString('hex')}${ext}`;
  const fullPath = path.resolve(schoolDir, fileKey);
  if (!fullPath.startsWith(`${schoolDir}${path.sep}`)) {
    throw new ApiError(400, 'Invalid media path');
  }
  await fs.promises.writeFile(fullPath, buffer, { mode: 0o644 });

  const publicId = `chh-sms/school-${Number(schoolId)}/${folder}/${fileKey}`;
  return {
    publicId,
    storageProvider: 'local_media',
    url: `/api/v1/schools/${Number(schoolId)}/media/${folder}/${fileKey}`,
    fileSizeBytes: buffer.length,
  };
};

export const resolveLocalPublicMediaPath = ({ schoolId, folder, filename }) => {
  if (!ALLOWED_MEDIA_FOLDERS.includes(folder)) {
    throw new ApiError(400, 'Invalid media folder');
  }
  const cleanName = path.basename(String(filename || ''));
  if (!cleanName || cleanName !== filename) {
    throw new ApiError(400, 'Invalid media filename');
  }
  const fullPath = path.resolve(PUBLIC_MEDIA_DIR, `school-${Number(schoolId)}`, folder, cleanName);
  const expectedRoot = path.resolve(PUBLIC_MEDIA_DIR, `school-${Number(schoolId)}`, folder);
  if (!fullPath.startsWith(`${expectedRoot}${path.sep}`)) {
    throw new ApiError(403, 'Invalid media path');
  }
  return fullPath;
};

export const verifyCloudinaryConnection = async (env = process.env) => {
  const cloudName = env.CLOUDINARY_CLOUD_NAME;
  const apiKey = env.CLOUDINARY_API_KEY;
  const apiSecret = env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    console.warn('[Cloudinary] not configured (set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET — using local fallback)');
    return false;
  }

  try {
    const auth = Buffer.from(`${apiKey}:${apiSecret}`).toString('base64');
    const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/ping`, {
      method: 'GET',
      headers: { Authorization: `Basic ${auth}` },
      signal: globalThis.AbortSignal?.timeout ? globalThis.AbortSignal.timeout(5000) : undefined,
    });
    if (!res.ok) {
      console.warn(`[Cloudinary (${cloudName})] connection failed (HTTP ${res.status})`);
      return false;
    }
    console.log(`[Cloudinary (${cloudName})] connected successfully`);
    return true;
  } catch (err) {
    console.warn(`[Cloudinary (${cloudName})] connection failed: ${err.message}`);
    return false;
  }
};
