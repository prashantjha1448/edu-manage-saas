import { useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useToast } from '../../context/ToastContext.jsx';

export default function CloudinaryUploadField({
  schoolId,
  folder = 'students',
  label = 'Upload Image',
  valueUrl = '',
  publicId = '',
  onChange,
}) {
  const { pushToast } = useToast();
  const [uploading, setUploading] = useState(false);

  async function handleFileSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const sigRes = await adminErpApi.signMediaUpload(schoolId, folder);
      const sig = sigRes?.data;

      if (sig?.configured && sig?.uploadUrl) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('api_key', sig.apiKey);
        fd.append('timestamp', String(sig.timestamp));
        fd.append('folder', sig.folder);
        fd.append('signature', sig.signature);

        const cloudRes = await fetch(sig.uploadUrl, { method: 'POST', body: fd });
        const cloudJson = await cloudRes.json();
        if (!cloudRes.ok || !cloudJson?.public_id) {
          throw new Error(cloudJson?.error?.message || 'Cloudinary upload failed');
        }
        onChange?.({ publicId: cloudJson.public_id, url: cloudJson.secure_url });
      } else {
        const localRes = await adminErpApi.uploadMediaFile(schoolId, folder, file);
        onChange?.({
          publicId: localRes.data.publicId,
          url: localRes.data.url,
        });
      }
      pushToast(`${label} uploaded.`);
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  return (
    <div className="apple-field" style={{ gap: '0.45rem' }}>
      <label>{label}</label>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
        {valueUrl && (
          <img
            src={valueUrl}
            alt={label}
            style={{
              width: 44,
              height: 44,
              borderRadius: 10,
              objectFit: 'cover',
              border: '1px solid var(--apple-border)',
            }}
          />
        )}
        <label className="apple-btn apple-btn-ghost apple-btn-sm" style={{ cursor: uploading ? 'wait' : 'pointer' }}>
          <Upload size={14} aria-hidden="true" /> {uploading ? 'Uploading...' : valueUrl ? 'Replace File' : 'Choose Image File'}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={uploading}
            style={{ display: 'none' }}
            onChange={handleFileSelect}
          />
        </label>
        {(valueUrl || publicId) && (
          <button
            type="button"
            className="apple-btn apple-btn-ghost apple-btn-sm"
            onClick={() => onChange?.({ publicId: '', url: '' })}
          >
            <Trash2 size={13} aria-hidden="true" /> Clear
          </button>
        )}
      </div>
      {publicId && (
        <div style={{ fontSize: '0.73rem', color: 'var(--apple-text-secondary)' }}>
          Asset ID: <code>{publicId}</code>
        </div>
      )}
    </div>
  );
}
