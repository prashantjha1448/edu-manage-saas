export const parseUserAgent = (rawUa = '') => {
  const ua = String(rawUa || '');
  if (!ua) {
    return { browser: 'Unknown', os: 'Unknown', deviceType: 'Desktop' };
  }

  let deviceType = 'Desktop';
  if (/ipad|tablet/i.test(ua)) deviceType = 'Tablet';
  else if (/mobile|iphone|android.*mobile|dart/i.test(ua)) deviceType = 'Mobile';
  else if (/curl|postman|node|insomnia|undici/i.test(ua)) deviceType = 'API Client';

  let os = 'Unknown';
  if (/windows nt/i.test(ua)) os = 'Windows';
  else if (/iphone|ipad|ipod|ios/i.test(ua)) os = 'iOS';
  else if (/mac os x|macintosh/i.test(ua)) os = 'macOS';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/linux/i.test(ua)) os = 'Linux';

  let browser = 'Unknown';
  if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/opr\//i.test(ua) || /opera/i.test(ua)) browser = 'Opera';
  else if (/chrome|crios/i.test(ua)) browser = 'Chrome';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/safari/i.test(ua) && !/chrome|crios/i.test(ua)) browser = 'Safari';
  else if (/dart/i.test(ua)) browser = 'SchoolHub Mobile App';
  else if (/curl/i.test(ua)) browser = 'cURL';
  else if (/undici|node/i.test(ua)) browser = 'Node Fetch';

  return { browser, os, deviceType };
};

export const resolveApproxLocation = ({ headers = {}, ipAddress = '' } = {}) => {
  const city = headers['x-vercel-ip-city'] || headers['x-geo-city'] || headers['cf-ipcity'];
  const region = headers['x-vercel-ip-country-region'] || headers['x-geo-region'];
  const country = headers['x-vercel-ip-country'] || headers['cf-ipcountry'] || headers['x-geo-country'];

  const parts = [city, region, country]
    .map((v) => (typeof v === 'string' ? decodeURIComponent(v).trim() : ''))
    .filter(Boolean);
  if (parts.length > 0) return parts.join(', ');

  const ip = String(ipAddress || '').trim();
  if (!ip) return 'Unknown';
  if (ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1' || ip.startsWith('192.168.') || ip.startsWith('10.')) {
    return 'Local Network';
  }
  return 'Approximate IP Location Unavailable';
};
