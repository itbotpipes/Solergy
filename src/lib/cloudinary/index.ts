/**
 * Web-standard Cloudinary REST & Web Crypto signing client.
 * Compatible with Cloudflare Workers (workerd), Edge Runtime, and Node.js
 * with zero dependency on the Node-only `cloudinary` SDK.
 */

function getCloudinaryConfig() {
  const cloudName =
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  return { cloudName, apiKey, apiSecret };
}

export function isCloudinaryConfigured(): boolean {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  return Boolean(cloudName && apiKey && apiSecret);
}

async function sha1Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function signCloudinaryParams(
  params: Record<string, string | number>,
  apiSecret: string
): Promise<string> {
  const sortedKeys = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== '')
    .sort();
  const toSign = sortedKeys.map((k) => `${k}=${params[k]}`).join('&') + apiSecret;
  return sha1Hex(toSign);
}

export async function generateUploadSignature(folder: string = 'solergy/products'): Promise<{
  timestamp: number;
  signature: string;
  apiKey: string;
  cloudName: string;
  folder: string;
}> {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  if (!apiSecret || !apiKey || !cloudName) {
    throw new Error('Cloudinary environment variables are missing');
  }

  const timestamp = Math.round(Date.now() / 1000);
  const signature = await signCloudinaryParams({ timestamp, folder }, apiSecret);

  return {
    timestamp,
    signature,
    apiKey,
    cloudName,
    folder,
  };
}

export async function deleteCloudinaryAsset(
  publicId: string,
  resourceType: 'image' | 'video' = 'image'
): Promise<boolean> {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  if (!cloudName || !apiKey || !apiSecret) return false;

  try {
    const timestamp = Math.round(Date.now() / 1000);
    const signature = await signCloudinaryParams({ public_id: publicId, timestamp }, apiSecret);

    const form = new FormData();
    form.append('public_id', publicId);
    form.append('timestamp', String(timestamp));
    form.append('api_key', apiKey);
    form.append('signature', signature);

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/destroy`,
      {
        method: 'POST',
        body: form,
      }
    );

    if (!res.ok) return false;
    const data = (await res.json()) as { result?: string };
    return data.result === 'ok';
  } catch (err) {
    console.error('Error deleting asset from Cloudinary:', err);
    return false;
  }
}

export async function listCloudinaryAssets(
  options: { maxResults?: number; prefix?: string; resourceType?: 'image' | 'video' } = {}
) {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  if (!cloudName || !apiKey || !apiSecret) return [];

  try {
    const { maxResults = 50, prefix, resourceType = 'image' } = options;
    const params = new URLSearchParams({ max_results: String(maxResults) });
    if (prefix) {
      params.set('prefix', prefix);
    }

    const authHeader = `Basic ${btoa(`${apiKey}:${apiSecret}`)}`;
    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(
        cloudName
      )}/resources/${resourceType}/upload?${params.toString()}`,
      {
        headers: { Authorization: authHeader },
        cache: 'no-store',
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      console.error('Error listing Cloudinary assets:', res.status, errText);
      return [];
    }

    const result = (await res.json()) as { resources?: any[] };
    return (result.resources || []).map((asset: any) => ({
      id: asset.asset_id || asset.public_id,
      publicId: asset.public_id,
      url: asset.secure_url,
      type: asset.resource_type || resourceType,
      name: asset.public_id.split('/').pop() || asset.public_id,
      format: asset.format,
      bytes: asset.bytes,
      width: asset.width,
      height: asset.height,
      createdAt: asset.created_at,
    }));
  } catch (err) {
    console.error('Error listing Cloudinary assets:', err);
    return [];
  }
}

export function getOptimizedImageUrl(
  publicIdOrUrl: string,
  options: { width?: number; height?: number; quality?: string } = {}
): string {
  if (!publicIdOrUrl) return '';
  if (publicIdOrUrl.startsWith('http://') || publicIdOrUrl.startsWith('https://')) {
    return publicIdOrUrl;
  }

  const { cloudName } = getCloudinaryConfig();
  if (!cloudName) {
    return publicIdOrUrl;
  }

  const { width = 1200, quality = 'auto' } = options;
  return `https://res.cloudinary.com/${encodeURIComponent(
    cloudName
  )}/image/upload/f_auto,q_${quality},w_${width},c_limit/${publicIdOrUrl}`;
}
