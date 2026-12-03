import type { TextTo3DConfig, TextTo3DProviderType } from '../types/vehicle';

const STORAGE_KEY_3D = 'atelier_motor_text_to_3d_v2';
const STORAGE_KEY_SKETCHFAB = 'atelier_motor_sketchfab_token_v1';

export interface SketchfabModelCard {
  uid: string;
  name: string;
  author: string;
  thumbnailUrl: string;
  faceCount: number;
  license: string;
  viewerUrl: string;
}

export function loadTextTo3DConfig(): TextTo3DConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_3D);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TextTo3DConfig>;
      const provider: TextTo3DProviderType = parsed.provider === 'meshy' ? 'meshy' : 'tripo3d';
      return {
        provider,
        apiKey: parsed.apiKey || '',
        corsProxyUrl: parsed.corsProxyUrl || '',
      };
    }
  } catch {
    // ignore
  }
  return {
    provider: 'tripo3d',
    apiKey: '',
    corsProxyUrl: '',
  };
}

export function saveTextTo3DConfig(cfg: TextTo3DConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY_3D, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function loadSketchfabToken(): string {
  try {
    return localStorage.getItem(STORAGE_KEY_SKETCHFAB) || '';
  } catch {
    return '';
  }
}

export function saveSketchfabToken(token: string): void {
  try {
    localStorage.setItem(STORAGE_KEY_SKETCHFAB, token.trim());
  } catch {
    // ignore
  }
}

export function applyCorsProxy(url: string, corsProxyUrl?: string): string {
  const proxy = (corsProxyUrl || '').trim();
  if (!proxy) return url;
  if (proxy.includes('{url}')) return proxy.replace('{url}', encodeURIComponent(url));
  return proxy.endsWith('/') || proxy.endsWith('=') ? `${proxy}${url}` : `${proxy}/${url}`;
}

async function sleep(ms: number): Promise<void> {
  return new Promise((r) => window.setTimeout(r, ms));
}

/**
 * Generates a high-detail PBR `.glb` 3D model via Tripo3D v3 or Meshy v2 Text-to-3D APIs
 * with live 0%-100% progress updates and returns the downloaded binary GLB Blob.
 */
export async function generateGlbViaApi(
  vehicleName: string,
  config: TextTo3DConfig,
  onProgress: (pct: number, status: string) => void
): Promise<{ blob: Blob; modelUrl: string }> {
  const apiKey = config.apiKey.trim();
  if (!apiKey) {
    throw new Error(`Enter your ${config.provider === 'tripo3d' ? 'Tripo3D' : 'Meshy'} API key first.`);
  }

  const prompt = `${vehicleName}, automotive studio 3D model, separated wheels and body, high detail PBR`;

  if (config.provider === 'tripo3d') {
    onProgress(5, 'Submitting Tripo3D v3.1 task...');
    const createUrl = applyCorsProxy('https://openapi.tripo3d.ai/v3/generation/text-to-model', config.corsProxyUrl);
    const createRes = await fetch(createUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        prompt,
        model: 'v3.1-20260211',
        texture: true,
        pbr: true,
        texture_quality: 'detailed',
      }),
    });

    if (!createRes.ok) {
      throw new Error(`Tripo3D error HTTP ${createRes.status}`);
    }
    const createJson = (await createRes.json()) as {
      data?: { task_id?: string };
      task_id?: string;
    };
    const taskId = createJson.data?.task_id || createJson.task_id;
    if (!taskId) throw new Error('Tripo3D did not return a task_id');

    const pollBase = `https://openapi.tripo3d.ai/v3/tasks/${encodeURIComponent(taskId)}`;
    for (let attempt = 0; attempt < 120; attempt++) {
      await sleep(3000);
      const pollRes = await fetch(applyCorsProxy(pollBase, config.corsProxyUrl), {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!pollRes.ok) throw new Error(`Tripo3D poll error HTTP ${pollRes.status}`);
      const pollJson = (await pollRes.json()) as {
        data?: {
          status?: string;
          progress?: number;
          output?: { model_url?: string; pbr_model?: string; model?: string };
        };
      };
      const status = pollJson.data?.status || 'running';
      const pct = Math.max(8, Math.min(96, Number(pollJson.data?.progress ?? attempt * 3)));
      onProgress(pct, `Tripo3D: ${status} (${pct}%)`);

      if (status === 'success') {
        const modelUrl =
          pollJson.data?.output?.model_url ||
          pollJson.data?.output?.pbr_model ||
          pollJson.data?.output?.model;
        if (!modelUrl) throw new Error('Tripo3D completed without model_url');
        onProgress(98, 'Downloading generated .glb mesh...');
        const binRes = await fetch(applyCorsProxy(modelUrl, config.corsProxyUrl));
        if (!binRes.ok) throw new Error(`Failed to download .glb (HTTP ${binRes.status})`);
        const blob = await binRes.blob();
        onProgress(100, '3D model ready!');
        return { blob, modelUrl };
      }
      if (status === 'failed' || status === 'cancelled' || status === 'banned') {
        throw new Error(`Tripo3D generation ${status}`);
      }
    }
    throw new Error('Tripo3D generation timed out');
  } else {
    // Meshy v2 Text-to-3D (Preview -> Refine with PBR)
    onProgress(5, 'Starting Meshy 7.1 preview generation...');
    const baseEndpoint = 'https://api.meshy.ai/openapi/v2/text-to-3d';
    const previewRes = await fetch(applyCorsProxy(baseEndpoint, config.corsProxyUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        mode: 'preview',
        ai_model: 'meshy-7.1',
        prompt,
      }),
    });
    if (!previewRes.ok) throw new Error(`Meshy preview error HTTP ${previewRes.status}`);
    const previewJson = (await previewRes.json()) as { result?: string };
    const previewId = previewJson.result;
    if (!previewId) throw new Error('Meshy did not return preview task ID');

    // Poll preview (0% -> 50%)
    for (let i = 0; i < 100; i++) {
      await sleep(3000);
      const r = await fetch(applyCorsProxy(`${baseEndpoint}/${encodeURIComponent(previewId)}`, config.corsProxyUrl), {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!r.ok) throw new Error(`Meshy poll error HTTP ${r.status}`);
      const d = (await r.json()) as { status?: string; progress?: number };
      const pct = Math.round(5 + ((d.progress ?? 0) * 0.45));
      onProgress(pct, `Meshy preview: ${d.status || 'IN_PROGRESS'} (${pct}%)`);
      if (d.status === 'SUCCEEDED') break;
      if (d.status === 'FAILED' || d.status === 'EXPIRED') throw new Error(`Meshy preview ${d.status}`);
    }

    onProgress(52, 'Starting Meshy PBR texture refine pass...');
    const refineRes = await fetch(applyCorsProxy(baseEndpoint, config.corsProxyUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        mode: 'refine',
        preview_task_id: previewId,
        enable_pbr: true,
      }),
    });
    if (!refineRes.ok) throw new Error(`Meshy refine error HTTP ${refineRes.status}`);
    const refineJson = (await refineRes.json()) as { result?: string };
    const refineId = refineJson.result;
    if (!refineId) throw new Error('Meshy did not return refine task ID');

    for (let i = 0; i < 100; i++) {
      await sleep(3000);
      const r = await fetch(applyCorsProxy(`${baseEndpoint}/${encodeURIComponent(refineId)}`, config.corsProxyUrl), {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!r.ok) throw new Error(`Meshy refine poll error HTTP ${r.status}`);
      const d = (await r.json()) as {
        status?: string;
        progress?: number;
        model_urls?: { glb?: string };
      };
      const pct = Math.round(52 + ((d.progress ?? 0) * 0.44));
      onProgress(pct, `Meshy refine: ${d.status || 'IN_PROGRESS'} (${pct}%)`);
      if (d.status === 'SUCCEEDED') {
        const modelUrl = d.model_urls?.glb;
        if (!modelUrl) throw new Error('Meshy refine succeeded without glb URL');
        onProgress(98, 'Downloading PBR .glb mesh...');
        const binRes = await fetch(applyCorsProxy(modelUrl, config.corsProxyUrl));
        if (!binRes.ok) throw new Error(`Failed to download .glb (HTTP ${binRes.status})`);
        const blob = await binRes.blob();
        onProgress(100, '3D model ready!');
        return { blob, modelUrl };
      }
      if (d.status === 'FAILED' || d.status === 'EXPIRED') throw new Error(`Meshy refine ${d.status}`);
    }
    throw new Error('Meshy refine timed out');
  }
}

/**
 * Searches downloadable 3D models via Sketchfab Data API v3 (public endpoint, no token required for search).
 */
export async function searchSketchfabModels(query: string): Promise<SketchfabModelCard[]> {
  const q = query.trim();
  if (!q) return [];
  const url = `https://api.sketchfab.com/v3/search?type=models&downloadable=true&q=${encodeURIComponent(q)}&count=12`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Sketchfab search HTTP ${res.status}`);
  const data = (await res.json()) as {
    results?: Array<{
      uid: string;
      name: string;
      faceCount?: number;
      viewerUrl?: string;
      user?: { displayName?: string; username?: string };
      license?: { label?: string };
      thumbnails?: { images?: Array<{ url: string; width: number }> };
    }>;
  };

  return (data.results || []).map((item) => {
    const imgs = item.thumbnails?.images || [];
    const bestThumb =
      imgs.find((im) => im.width >= 300 && im.width <= 720)?.url ||
      imgs[0]?.url ||
      '';
    return {
      uid: item.uid,
      name: item.name,
      author: item.user?.displayName || item.user?.username || 'Sketchfab Artist',
      thumbnailUrl: bestThumb,
      faceCount: item.faceCount || 0,
      license: item.license?.label || 'CC / Free',
      viewerUrl: item.viewerUrl || `https://sketchfab.com/3d-models/${item.uid}`,
    };
  });
}

/**
 * Downloads a Sketchfab model's `.glb` binary using the user's Sketchfab Personal API Token.
 */
export async function downloadSketchfabGlb(
  uid: string,
  sketchfabToken: string,
  corsProxyUrl?: string
): Promise<Blob> {
  const token = sketchfabToken.trim();
  if (!token) {
    throw new Error('Add a free Sketchfab Personal API Token in Settings to enable 1-click .glb download.');
  }

  const dlInfoUrl = applyCorsProxy(
    `https://api.sketchfab.com/v3/models/${encodeURIComponent(uid)}/download`,
    corsProxyUrl
  );
  const res = await fetch(dlInfoUrl, {
    headers: { Authorization: `Token ${token}` },
  });
  if (!res.ok) {
    throw new Error(`Sketchfab download auth failed (HTTP ${res.status}). Check your API token.`);
  }
  const json = (await res.json()) as {
    glb?: { url?: string };
    gltf?: { url?: string };
  };
  const glbUrl = json.glb?.url;
  if (!glbUrl) {
    throw new Error('This Sketchfab model does not provide a direct .glb download.');
  }

  const binRes = await fetch(applyCorsProxy(glbUrl, corsProxyUrl));
  if (!binRes.ok) {
    throw new Error(`Could not fetch Sketchfab .glb file (HTTP ${binRes.status}).`);
  }
  return binRes.blob();
}
