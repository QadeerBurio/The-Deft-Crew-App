import { fetchWithTimeout } from '../config/timeouts';

const PROFILE_UPLOAD_URL = 'https://api.cloudinary.com/v1_1/decaxpera/auto/upload';

export function savedProfilePhoto(user, professionalProfile) {
  const uri = user?.profileImage ?? professionalProfile?.photoUrl;
  return typeof uri === 'string' && /^https?:\/\//i.test(uri) ? uri : null;
}

export async function uploadProfilePhoto({ uri, fileName, mimeType }) {
  const body = new FormData();
  body.append('file', {
    uri,
    name: fileName || `profile_${Date.now()}.jpg`,
    type: mimeType || 'image/jpeg',
  });
  body.append('upload_preset', 'tdc_profiles');
  const response = await fetchWithTimeout(PROFILE_UPLOAD_URL, { method: 'POST', body });
  const data = await response.json();
  if (!response.ok || typeof data.secure_url !== 'string' || !data.secure_url.startsWith('https://')) {
    throw new Error('Could not upload profile photo');
  }
  return data.secure_url;
}
