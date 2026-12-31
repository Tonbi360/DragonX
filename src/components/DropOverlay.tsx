import { Upload } from 'lucide-react';

interface DropOverlayProps {
  visible: boolean;
}

export function DropOverlay({ visible }: DropOverlayProps) {
  if (!visible) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center p-6"
      style={{ backgroundColor: 'rgba(14, 19, 25, 0.76)' }}
    >
      <div className="flex flex-col items-center rounded-xl border border-dashed border-[#f59e0b] bg-[#11161d] px-10 py-8 text-center">
        <Upload className="h-8 w-8 text-[#f59e0b]" />
        <p className="mt-3 text-base font-semibold text-slate-100">
          Drop your .glb or .gltf model
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Opened locally in your browser to check rigging, bones, and animations
        </p>
      </div>
    </div>
  );
}
