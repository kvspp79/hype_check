import React, { useRef, useState } from 'react';

interface TiltCardProps {
  children: React.ReactNode;
  className?: string;
  reduceMotion?: boolean;
  maxTilt?: number;
}

/**
 * 3D hover tilt card (max 8 deg) with soft glare overlay.
 * Disables tilt cleanly when reduceMotion is active or on touch-only pointers.
 */
export const TiltCard: React.FC<TiltCardProps> = ({
  children,
  className = '',
  reduceMotion = false,
  maxTilt = 7,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [style, setStyle] = useState<React.CSSProperties>({});
  const [glare, setGlare] = useState<{ x: number; y: number; opacity: number }>({
    x: 50,
    y: 50,
    opacity: 0,
  });

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (reduceMotion || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const clampedTilt = Math.min(8, maxTilt);
    const rotateY = (px - 0.5) * 2 * clampedTilt;
    const rotateX = (0.5 - py) * 2 * clampedTilt;

    setStyle({
      transform: `perspective(900px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translateZ(0)`,
      transition: 'transform 120ms ease-out',
    });
    setGlare({ x: px * 100, y: py * 100, opacity: 0.14 });
  };

  const handleLeave = () => {
    if (reduceMotion) return;
    setStyle({
      transform: 'perspective(900px) rotateX(0deg) rotateY(0deg) translateZ(0)',
      transition: 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
    });
    setGlare((g) => ({ ...g, opacity: 0 }));
  };

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={reduceMotion ? undefined : style}
      className={`relative overflow-hidden ${className}`}
    >
      {!reduceMotion && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-200"
          style={{
            opacity: glare.opacity,
            background: `radial-gradient(circle at ${glare.x}% ${glare.y}%, rgba(255,255,255,0.45), transparent 60%)`,
          }}
        />
      )}
      {children}
    </div>
  );
};
