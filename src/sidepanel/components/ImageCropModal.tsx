import { Check, Crop, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { cropDataUrlByNormalizedRect, type NormalizedRect } from '../../shared/imageUtils';

interface ImageCropModalProps {
  imageDataUrl: string;
  onConfirm: (croppedDataUrl: string) => void;
  onCancel: () => void;
}

export function ImageCropModal({
  imageDataUrl,
  onConfirm,
  onCancel,
}: ImageCropModalProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [rect, setRect] = useState<NormalizedRect>({
    x: 0.06,
    y: 0.26,
    width: 0.88,
    height: 0.44,
  });
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [cropping, setCropping] = useState(false);

  const toNormalizedPoint = (clientX: number, clientY: number) => {
    const el = stageRef.current;
    if (!el) return { x: 0, y: 0 };
    const bounds = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - bounds.left) / Math.max(1, bounds.width)));
    const y = Math.max(0, Math.min(1, (clientY - bounds.top) / Math.max(1, bounds.height)));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toNormalizedPoint(e.clientX, e.clientY);
    setDragStart(pt);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    const pt = toNormalizedPoint(e.clientX, e.clientY);
    const x = Math.min(dragStart.x, pt.x);
    const y = Math.min(dragStart.y, pt.y);
    const width = Math.abs(pt.x - dragStart.x);
    const height = Math.abs(pt.y - dragStart.y);
    if (width > 0.04 && height > 0.04) {
      setRect({ x, y, width, height });
    }
  };

  const handlePointerUp = () => {
    setDragStart(null);
  };

  const handleApplyCrop = async () => {
    setCropping(true);
    try {
      const cropped = await cropDataUrlByNormalizedRect(imageDataUrl, rect);
      onConfirm(cropped);
    } finally {
      setCropping(false);
    }
  };

  return (
    <div className="crop-modal-backdrop" role="dialog" aria-modal="true" aria-label="裁剪公式或段落区域">
      <div className="crop-modal-card">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '8px',
          }}
        >
          <span style={{ fontSize: '13px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <Crop size={14} />
            在图上滑动框选重点公式/段落
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onCancel}
            aria-label="关闭裁剪"
          >
            <X size={15} />
          </button>
        </div>

        <div
          ref={stageRef}
          className="crop-stage"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        >
          <img
            src={imageDataUrl}
            alt="待裁剪截屏"
            draggable={false}
            style={{ width: '100%', height: 'auto', maxHeight: '56vh', objectFit: 'contain', display: 'block' }}
          />
          <div
            className="crop-selection"
            style={{
              left: `${rect.x * 100}%`,
              top: `${rect.y * 100}%`,
              width: `${rect.width * 100}%`,
              height: `${rect.height * 100}%`,
            }}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '12px' }}>
          <button
            id="btn-crop-cancel"
            type="button"
            className="btn btn-secondary"
            onClick={onCancel}
          >
            取消（使用整图）
          </button>
          <button
            id="btn-crop-confirm"
            type="button"
            className="btn btn-primary"
            disabled={cropping}
            onClick={handleApplyCrop}
          >
            <Check size={14} />
            {cropping ? '裁剪中…' : '确认裁剪'}
          </button>
        </div>
      </div>
    </div>
  );
}
