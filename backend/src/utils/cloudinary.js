import crypto from 'crypto';
import { ApiError } from './ApiError.js';

export const ALLOWED_MEDIA_FOLDERS = ['avatars', 'students', 'documents', 'homework', 'social'];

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
