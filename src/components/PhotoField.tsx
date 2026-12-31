import { useMutation } from '@tanstack/react-query';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { API_URL } from '@/lib/api';

const MAX_PHOTO = 5 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Upload, drop, replace or remove a photo. It goes straight to the API, which checks and re-encodes it. */
export function PhotoField({ url: saved, fallback, upload, remove, onChanged, hint = 'JPEG, PNG or WebP, up to 5 MB. Shown on the website, app and counter.' }: { url: string | null; fallback: ReactNode; upload: (f: File) => Promise<{ imageUrl: string | null }>; remove: () => Promise<unknown>; onChanged: () => void; hint?: string }) {
  const [url, setUrl] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const up = useMutation({
    mutationFn: upload,
    onSuccess: (r) => { setUrl(r.imageUrl); setError(null); onChanged(); },
    onError: (e) => setError(e instanceof Error ? e.message : 'Upload failed.'),
  });
  const del = useMutation({
    mutationFn: remove,
    onSuccess: () => { setUrl(null); onChanged(); },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not remove the photo.'),
  });
  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!PHOTO_TYPES.includes(f.type)) return setError('Use a JPEG, PNG or WebP photo.');
    if (f.size > MAX_PHOTO) return setError('That photo is over 5 MB. Please use a smaller one.');
    setError(null);
    up.mutate(f);
  };
  return (
    <div>
      <label
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]); }}
        className={`flex cursor-pointer items-center gap-4 rounded-[18px] border-2 border-dashed p-3 transition ${over ? 'border-acc bg-acc/10' : 'border-line hover:border-warn'}`}
      >
        <span className="size-20 shrink-0 overflow-hidden rounded-[14px]">{url ? <img src={`${API_URL}${url}`} alt="" className="size-full object-cover" /> : fallback}</span>
        <span className="flex-1 text-sm">
          <b className="flex items-center gap-2">{up.isPending ? <Loader2 size={15} className="animate-spin" /> : <ImagePlus size={15} />} {up.isPending ? 'Uploading…' : url ? 'Replace photo' : 'Upload a photo'}</b>
          <span className="text-xs text-mute">{hint}</span>
        </span>
        <input type="file" accept={PHOTO_TYPES.join(',')} className="sr-only" disabled={up.isPending} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      </label>
      {url && <button type="button" className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-bad hover:underline" disabled={del.isPending} onClick={() => del.mutate()}><Trash2 size={13} /> Remove photo</button>}
      {error && <p role="alert" className="mt-2 text-xs text-bad">{error}</p>}
    </div>
  );
}
