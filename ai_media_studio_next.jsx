/*
AI Media Studio — Next.js Template
Text→Image, Image→Image, and Image→Video (Veo 3)

Stack:
- Next.js 14 (App Router) + TypeScript
- TailwindCSS + shadcn/ui + lucide-react
- API routes: /api/image (OpenAI gpt-image-1 or Stability), /api/video (Google Veo 3 via Gemini API or Vertex AI)

⚠️ Notes
- Replace placeholder API keys in .env.local
- This template uses provider adapters. Choose providers via ENV.
- Image endpoints default to OpenAI gpt-image-1 for high quality; video uses Google Veo 3 (Gemini API) for 1080p/vertical.
- Uploads are converted to base64 strings client-side and posted as JSON to keep server simple.
*/

// ──────────────────────────────────────────────────────────────────────────────
// package.json
// ──────────────────────────────────────────────────────────────────────────────
export const pkg = `{
  "name": "ai-media-studio",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "dev": "next dev -p 3000",
    "build": "next build",
    "start": "next start -p 3000",
    "postinstall": "prisma generate || true"
  },
  "dependencies": {
    "next": "14.2.5",
    "react": "18.3.1",
    "react-dom": "18.3.1",
    "lucide-react": "^0.452.0",
    "zod": "^3.23.8",
    "form-data": "^4.0.0"
  },
  "devDependencies": {
    "typescript": "^5.5.4",
    "@types/node": "^20.11.30"
  }
}`

// ──────────────────────────────────────────────────────────────────────────────
// next.config.mjs
// ──────────────────────────────────────────────────────────────────────────────
export const nextConfig = `/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: { serverActions: { bodySizeLimit: '20mb' } },
};
export default nextConfig;`

// ──────────────────────────────────────────────────────────────────────────────
// .env.example  (rename to .env.local)
// ──────────────────────────────────────────────────────────────────────────────
export const env = `# Image provider (openai|stability)
IMAGE_PROVIDER=openai
OPENAI_API_KEY=sk-xxx

# Video provider (google_gemini|vertex)
VIDEO_PROVIDER=google_gemini
GOOGLE_API_KEY=AIza-xxx  # Gemini API key
# If using Vertex AI instead of Gemini API (service account required):
GOOGLE_PROJECT_ID=your-project
GOOGLE_LOCATION=us-central1
GOOGLE_VERTEX_TOKEN=ya29.xxx  # Optional: if fetching access token externally
`

// ──────────────────────────────────────────────────────────────────────────────
// app/layout.tsx
// ──────────────────────────────────────────────────────────────────────────────
export const layoutTsx = `import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'AI Media Studio', description: 'Text→Image, Image→Image, and Image→Video (Veo 3)' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-zinc-50 text-zinc-900 antialiased">{children}</body>
    </html>
  );
}`

// ──────────────────────────────────────────────────────────────────────────────
// app/globals.css (minimal Tailwind-like utility styles without config)
// ──────────────────────────────────────────────────────────────────────────────
export const globalsCss = `*{box-sizing:border-box}html,body{margin:0;padding:0}input,button,textarea,select{font:inherit}
:root{--ring:rgba(0,0,0,0.08)}
.container{max-width:1100px;margin:0 auto;padding:24px}
.card{background:#fff;border:1px solid #eee;border-radius:16px;box-shadow:0 4px 16px rgba(0,0,0,.04)}
.btn{display:inline-flex;align-items:center;gap:8px;border:1px solid #ddd;border-radius:12px;padding:10px 14px;background:#111;color:#fff}
.btn.secondary{background:#fff;color:#111}
.input, .textarea, .select{width:100%;border:1px solid #ddd;border-radius:12px;padding:10px 12px}
.label{font-weight:600;margin-bottom:6px;display:block}
.grid{display:grid;gap:16px}
.grid-2{grid-template-columns:1fr 1fr}
.grid-3{grid-template-columns:repeat(3,1fr)}
.preview{border-radius:12px;border:1px dashed #ddd;overflow:hidden}
.badge{padding:4px 10px;background:#f4f4f5;border:1px solid #eee;border-radius:999px;font-size:12px}
hr{border:none;border-top:1px solid #eee;margin:16px 0}
`;

// ──────────────────────────────────────────────────────────────────────────────
// app/page.tsx — UI
// ──────────────────────────────────────────────────────────────────────────────
export const pageTsx = `"use client";
import { useEffect, useMemo, useState } from 'react';
import { Upload, Image as ImageIcon, Video, Wand2, Sparkles } from 'lucide-react';

type Mode = 'text-to-image' | 'image-to-image' | 'image-to-video';

export default function Home() {
  const [mode, setMode] = useState<Mode>('text-to-image');
  const [prompt, setPrompt] = useState('A cinematic calisthenics athlete on a rooftop at sunset, dramatic rim light, ultra-detailed');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [seed, setSeed] = useState<number | undefined>(undefined);
  const [ar, setAr] = useState('16:9');
  const [duration, setDuration] = useState(5); // seconds for video
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const needUpload = mode !== 'text-to-image';

  async function fileToBase64(file: File): Promise<string> {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }

  async function run() {
    setLoading(true); setErr(null); setResultUrl(null);
    try {
      const payload: any = { prompt, seed, aspectRatio: ar };
      if (needUpload && imageFile) {
        payload.imageBase64 = await fileToBase64(imageFile);
        payload.imageMime = imageFile.type || 'image/png';
      }
      if (mode === 'image-to-video') payload.duration = duration;

      const endpoint = mode === 'image-to-video' ? '/api/video' : '/api/image';
      const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setResultUrl(data.url);
    } catch (e: any) {
      setErr(e.message || 'Failed');
    } finally { setLoading(false); }
  }

  return (
    <div className="container">
      <div className="card" style={{padding:24}}>
        <h1 style={{display:'flex',alignItems:'center',gap:8,marginTop:0}}>
          <Sparkles size={24}/> AI Media Studio <span className="badge">Text→Image · Image→Image · Image→Video</span>
        </h1>
        <div className="grid grid-3">
          <button className={`btn ${mode==='text-to-image'?'':'secondary'}`} onClick={()=>setMode('text-to-image')}><Wand2 size={18}/> Text→Image</button>
          <button className={`btn ${mode==='image-to-image'?'':'secondary'}`} onClick={()=>setMode('image-to-image')}><ImageIcon size={18}/> Image→Image</button>
          <button className={`btn ${mode==='image-to-video'?'':'secondary'}`} onClick={()=>setMode('image-to-video')}><Video size={18}/> Image→Video (Veo 3)</button>
        </div>
        <hr/>

        <label className="label">Prompt</label>
        <textarea className="textarea" rows={4} value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder="Describe your scene..."/>

        {needUpload && (
          <div>
            <label className="label" style={{marginTop:12}}>Reference Image</label>
            <input className="input" type="file" accept="image/*" onChange={(e)=> setImageFile(e.target.files?.[0]||null)} />
          </div>
        )}

        <div className="grid grid-3" style={{marginTop:12}}>
          <div>
            <label className="label">Aspect Ratio</label>
            <select className="select" value={ar} onChange={e=>setAr(e.target.value)}>
              <option>16:9</option>
              <option>9:16</option>
              <option>1:1</option>
              <option>4:5</option>
            </select>
          </div>
          <div>
            <label className="label">Seed (optional)</label>
            <input className="input" type="number" placeholder="random" value={seed ?? ''} onChange={e=> setSeed(e.target.value? Number(e.target.value): undefined)} />
          </div>
          {mode==='image-to-video' && (
            <div>
              <label className="label">Duration (sec)</label>
              <input className="input" type="number" min={2} max={10} value={duration} onChange={e=>setDuration(Number(e.target.value))}/>
            </div>
          )}
        </div>

        <div style={{display:'flex',gap:12,marginTop:16}}>
          <button className="btn" onClick={run} disabled={loading}>{loading? 'Generating…' : 'Generate'}</button>
          <button className="btn secondary" onClick={()=>{setResultUrl(null);setErr(null);}}>Reset</button>
        </div>

        {err && <p style={{color:'#b00020',marginTop:12}}>Error: {err}</p>}

        {resultUrl && (
          <div className="preview" style={{marginTop:16}}>
            {mode==='image-to-video' ? (
              <video src={resultUrl} controls style={{width:'100%',height:'auto'}} />
            ) : (
              <img src={resultUrl} alt="result" style={{width:'100%',height:'auto'}} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}`

// ──────────────────────────────────────────────────────────────────────────────
// app/api/image/route.ts — Image generation (OpenAI gpt-image-1 or Stability)
// ──────────────────────────────────────────────────────────────────────────────
export const apiImage = `import { NextRequest, NextResponse } from 'next/server';

const IMAGE_PROVIDER = process.env.IMAGE_PROVIDER || 'openai';

export async function POST(req: NextRequest) {
  try {
    const { prompt, imageBase64, imageMime, seed, aspectRatio } = await req.json();

    if (!prompt) return NextResponse.json({ error: 'Missing prompt' }, { status: 400 });

    if (IMAGE_PROVIDER === 'openai') {
      const url = await generateWithOpenAI({ prompt, imageBase64, imageMime, seed, aspectRatio });
      return NextResponse.json({ url });
    }

    if (IMAGE_PROVIDER === 'stability') {
      const url = await generateWithStability({ prompt, imageBase64, imageMime, seed, aspectRatio });
      return NextResponse.json({ url });
    }

    return NextResponse.json({ error: 'Unsupported IMAGE_PROVIDER' }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}

async function generateWithOpenAI({ prompt, imageBase64, imageMime, seed, aspectRatio }: any): Promise<string> {
  const key = process.env.OPENAI_API_KEY!;
  const model = 'gpt-image-1';
  const headers = { 'Authorization': ` + "`Bearer ${key}`" + `, 'Content-Type': 'application/json' } as const;

  // If reference image is provided, use edits; else, generations.
  if (imageBase64) {
    const body = {
      model, prompt,
      // image input as base64 URI
      image: ` + "`data:${imageMime||'image/png'};base64,${imageBase64}`" + `,
      size: aspectRatio==='9:16' ? '1024x1792' : aspectRatio==='16:9' ? '1792x1024' : aspectRatio==='4:5' ? '1024x1280' : '1024x1024',
      seed,
    };
    const res = await fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(await res.text());
    const json = await res.json();
    return json.data[0].url as string;
  } else {
    const body = {
      model, prompt,
      size: aspectRatio==='9:16' ? '1024x1792' : aspectRatio==='16:9' ? '1792x1024' : aspectRatio==='4:5' ? '1024x1280' : '1024x1024',
      seed,
    };
    const res = await fetch('https://api.openai.com/v1/images/generations', { method: 'POST', headers, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(await res.text());
    const json = await res.json();
    return json.data[0].url as string;
  }
}

async function generateWithStability({ prompt, imageBase64, imageMime, seed, aspectRatio }: any): Promise<string> {
  const key = process.env.STABILITY_API_KEY!;
  const engine = 'stable-image-ultra';

  const res = await fetch(` + "`https://api.stability.ai/v2beta/stable-image/${engine}/${imageBase64 ? 'image-to-image' : 'text-to-image'}`" + `, {
    method: 'POST',
    headers: { 'Authorization': ` + "`Bearer ${key}`" + `, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      seed,
      aspect_ratio: aspectRatio || '16:9',
      image: imageBase64 ? ` + "`data:${imageMime||'image/png'};base64,${imageBase64}`" + ` : undefined,
    })
  });
  if (!res.ok) throw new Error(await res.text());
  const json = await res.json();
  return json.image_url as string; // Stability returns a URL in v2beta
}
`

// ──────────────────────────────────────────────────────────────────────────────
// app/api/video/route.ts — Video generation via Google Veo 3 (Gemini API)
// ──────────────────────────────────────────────────────────────────────────────
export const apiVideo = `import { NextRequest, NextResponse } from 'next/server';

const VIDEO_PROVIDER = process.env.VIDEO_PROVIDER || 'google_gemini';

export async function POST(req: NextRequest) {
  try {
    const { prompt, imageBase64, imageMime, aspectRatio, duration } = await req.json();
    if (!prompt) return NextResponse.json({ error: 'Missing prompt' }, { status: 400 });

    if (VIDEO_PROVIDER === 'google_gemini') {
      const url = await generateWithGeminiVeo({ prompt, imageBase64, imageMime, aspectRatio, duration });
      return NextResponse.json({ url });
    }

    if (VIDEO_PROVIDER === 'vertex') {
      const url = await generateWithVertexVeo({ prompt, imageBase64, imageMime, aspectRatio, duration });
      return NextResponse.json({ url });
    }

    return NextResponse.json({ error: 'Unsupported VIDEO_PROVIDER' }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}

async function generateWithGeminiVeo({ prompt, imageBase64, imageMime, aspectRatio, duration }: any): Promise<string> {
  const key = process.env.GOOGLE_API_KEY!;
  // Veo 3.1 video generation via Gemini API
  const model = 'veo-3.1';
  const endpoint = ` + "`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateVideo?key=${key}`" + `;

  const requestBody: any = {
    // See https://ai.google.dev/gemini-api/docs/video
    prompt,
    config: {
      aspectRatio: aspectRatio || '16:9', // supports '9:16' for vertical
      durationSeconds: Math.min(Math.max(Number(duration||5), 2), 10),
      outputMimeType: 'video/mp4',
      addAudio: true
    }
  };

  if (imageBase64) {
    requestBody.referenceImages = [{ inlineData: { mimeType: imageMime || 'image/png', data: imageBase64 } }];
  }

  const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(requestBody) });
  if (!res.ok) throw new Error(await res.text());
  const json = await res.json();
  // The API can return either a direct URL or a byte stream; here we assume a hosted URL in response.video.uri
  const url = json?.video?.uri || json?.result?.videoUrl;
  if (!url) throw new Error('No video URL returned from Gemini API');
  return url;
}

async function generateWithVertexVeo({ prompt, imageBase64, imageMime, aspectRatio, duration }: any): Promise<string> {
  const project = process.env.GOOGLE_PROJECT_ID!;
  const location = process.env.GOOGLE_LOCATION || 'us-central1';
  const accessToken = process.env.GOOGLE_VERTEX_TOKEN!; // Supply via service account flow

  const endpoint = ` + "`https://${location}-aiplatform.googleapis.com/v1/projects/${project}/locations/${location}/publishers/google/models/veo-3:generateVideo`" + `;

  const body: any = {
    // See https://cloud.google.com/vertex-ai/generative-ai/docs/video/overview
    prompt,
    aspectRatio: aspectRatio || '16:9',
    durationSeconds: Math.min(Math.max(Number(duration||5), 2), 10),
    outputMimeType: 'video/mp4',
    referenceImages: imageBase64 ? [{ inlineData: { mimeType: imageMime || 'image/png', data: imageBase64 } }] : undefined
  };

  const res = await fetch(endpoint, { method: 'POST', headers: { 'Authorization': ` + "`Bearer ${accessToken}`" + `, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(await res.text());
  const json = await res.json();
  const url = json?.video?.uri || json?.result?.videoUrl;
  if (!url) throw new Error('No video URL returned from Vertex');
  return url;
}
`;

// ──────────────────────────────────────────────────────────────────────────────
// README.md — quick start
// ──────────────────────────────────────────────────────────────────────────────
export const readme = `# AI Media Studio (Next.js)

Create images (text→image, image→image) and videos (image→video) using:
- **OpenAI Images API (gpt-image-1)** for high-quality images similar to ChatGPT's built-in image tool.
- **Google Veo 3** (via Gemini API \u0026 optional Vertex AI) for cinematic videos, including vertical 9:16.

## 1) Install
\`\`\`
pnpm i  # or npm i / yarn
\`\`\`

## 2) Configure Keys
Rename **.env.example** → **.env.local** and set:

- **OPENAI_API_KEY** — for images (gpt-image-1)
- **GOOGLE_API_KEY** — for Veo 3.1 via Gemini API (or use Vertex with service account)
- Optional: **STABILITY_API_KEY** if you switch IMAGE_PROVIDER=stability

## 3) Run
\`\`\`
pnpm dev
\`\`\`
Open http://localhost:3000

## Notes
- Aspect ratios: 16:9, 9:16 (vertical), 1:1, 4:5.
- Video duration capped at 10s in this template.
- The server returns a hosted URL if the provider hosts assets. For blob responses, adapt to stream bytes and persist to object storage (S3, GCS).
- For production, add authentication, rate limiting, storage (e.g., GCS signed URLs), and background job processing for long generations.
`;

// ──────────────────────────────────────────────────────────────────────────────
// (Virtual) file export for convenience — not required by Next.js
// ──────────────────────────────────────────────────────────────────────────────
export default function FilesNote() { return null }
