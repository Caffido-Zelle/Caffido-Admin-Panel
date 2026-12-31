import { Smartphone } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Modal } from '@/components/ui';

const why = (e: unknown) => {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError') return 'The browser isn’t allowed to use the camera. Allow it next to the address bar, then try again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'This computer has no camera. Scan with your phone instead, or type the code.';
  return 'The camera didn’t start. Close other apps that use it and try again, or type the code.';
};

/** Reads a QR code with this device's camera. Pictures stay in the browser: only the code is used. */
export function Scanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const done = useRef(onCode);
  useEffect(() => {
    done.current = onCode;
  });
  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const start = async () => {
      if (!('mediaDevices' in navigator)) throw new Error('no camera support');
      // Loaded only when someone scans, so the till opens as fast as before.
      const [{ default: read }, s] = await Promise.all([import('jsqr'), navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false })]);
      stream = s;
      const v = video.current;
      if (stopped || !v) return s.getTracks().forEach((t) => t.stop());
      v.srcObject = s;
      await v.play();
      const canvas = document.createElement('canvas');
      const g = canvas.getContext('2d', { willReadFrequently: true });
      const look = () => {
        if (stopped || !g) return;
        if (v.videoWidth) {
          canvas.width = Math.min(720, v.videoWidth);
          canvas.height = Math.round((canvas.width * v.videoHeight) / v.videoWidth);
          g.drawImage(v, 0, 0, canvas.width, canvas.height);
          const hit = read(g.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
          const code = hit?.data.trim().toUpperCase();
          if (code && /^[A-Z0-9]{10}$/.test(code)) {
            stopped = true;
            navigator.vibrate?.(60);
            return done.current(code);
          }
        }
        timer = setTimeout(look, 120);
      };
      look();
    };
    start().catch((e: unknown) => { if (!stopped) setError(why(e)); });
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return (
    <Modal open onClose={onClose} title="Scan a card or reward" width="max-w-md">
      {error ? <p role="alert" className="rounded-2xl bg-sunk p-5 text-sm">{error}</p> : (
        <div className="relative aspect-[4/3] overflow-hidden rounded-[22px] bg-black">
          <video ref={video} muted playsInline className="size-full object-cover" />
          <span className="pointer-events-none absolute inset-[16%] rounded-[24px] border-[3px] border-white/85" />
        </div>
      )}
      <p className="mt-4 text-sm text-mute">Hold the QR code from the customer’s app inside the frame.</p>
      <p className="mt-3 flex gap-3 rounded-2xl bg-sunk p-4 text-sm"><Smartphone size={18} className="mt-0.5 shrink-0 text-caramel" /><span>You can also use your phone: open the Caffido app with this same account, then <b>Sell → Scan for the computer</b>. The code shows up here by itself.</span></p>
    </Modal>
  );
}
