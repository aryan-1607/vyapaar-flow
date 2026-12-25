import { GODOWN_PALETTES, GODOWN_RACKS } from './godownData';
import { useTheme } from '../../theme/ThemeContext';

function IsoBox({ x, y, w = 24, h = 14, d = 26, top = '#D8A273', left = '#C68B59', right = '#99643A', stroke = '#030A1466' }) {
  const topPts = `${x},${y - h} ${x + w},${y} ${x},${y + h} ${x - w},${y}`;
  const leftPts = `${x - w},${y} ${x},${y + h} ${x},${y + h + d} ${x - w},${y + d}`;
  const rightPts = `${x + w},${y} ${x},${y + h} ${x},${y + h + d} ${x + w},${y + d}`;
  return (
    <g>
      <polygon points={topPts} fill={top} stroke={stroke} strokeWidth="0.9" />
      <polygon points={leftPts} fill={left} stroke={stroke} strokeWidth="0.9" />
      <polygon points={rightPts} fill={right} stroke={stroke} strokeWidth="0.9" />
    </g>
  );
}

/**
 * Static godown illustration shown before the lazy-loaded Three.js canvas
 * mounts, and permanently for reduced-motion, no-WebGL, or low-power devices.
 * It follows the active theme: sunlit cream in light mode, night navy in dark.
 */
export function GodownFallbackSvg({
  variant = 'hero',
  stepIndex = 3,
  selectedRackId = null,
  onSelectRack = null,
  className = '',
  ariaLabel = 'Theme-aware godown lit by a soft coral spotlight showing racks, cartons, low-stock amber shelf, green dispatch bay, and invoice slip.',
}) {
  const { isDark } = useTheme();
  const svg = GODOWN_PALETTES[isDark ? 'dark' : 'light'].svg;
  const isPostOrder = variant === 'hero' ? true : stepIndex >= 1;
  const isInvoiceOut = variant === 'hero' ? true : stepIndex >= 2;
  const isLowAmber = variant === 'hero' ? true : stepIndex >= 3;
  const isFulfilled = variant === 'hero' ? true : stepIndex >= 2;

  const rackById = (id) => GODOWN_RACKS.find((r) => r.id === id);
  const handleRack = (id) => {
    if (onSelectRack) onSelectRack(rackById(id));
  };

  return (
    <svg
      viewBox="0 0 640 460"
      role="img"
      aria-label={ariaLabel}
      className={`h-full w-full select-none ${className}`}
    >
      <defs>
        <radialGradient id="vf-torch-glow" cx="56%" cy="44%" r="48%">
          <stop offset="0%" stopColor={svg.glowStart} stopOpacity={svg.glowStartOpacity} />
          <stop offset="60%" stopColor={svg.glowMid} stopOpacity={svg.glowMidOpacity} />
          <stop offset="100%" stopColor={svg.glowEnd} stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="640" height="460" fill="transparent" />
      <rect width="640" height="460" fill="url(#vf-torch-glow)" />

      <g transform="translate(300, 262)">
        {/* Concrete floor slab (navy at night, warm cream in daylight) */}
        <polygon points="0,-135 245,0 0,135 -245,0" fill={svg.floorTop} stroke={svg.floorStroke} strokeWidth="1.5" />
        <polygon points="0,135 245,0 245,18 0,153" fill={svg.floorLeft} />
        <polygon points="0,135 -245,0 -245,18 0,153" fill={svg.floorRight} />

        {/* Aisle guide lines */}
        <line x1="-130" y1="0" x2="115" y2="-135" stroke={svg.guide} strokeOpacity={svg.guideOpacity} strokeWidth="1.5" strokeDasharray="6 6" />
        <line x1="-60" y1="100" x2="160" y2="-22" stroke={svg.guide} strokeOpacity={svg.guideOpacity} strokeWidth="1.5" strokeDasharray="6 6" />

        {/* Dispatch bay pad */}
        <polygon
          points="75,38 158,-8 208,20 125,66"
          fill={isFulfilled ? '#1F9D6B' : svg.bayIdle}
          fillOpacity={isFulfilled ? '0.28' : svg.bayIdleOpacity}
          stroke={isFulfilled ? '#1F9D6B' : svg.bayStroke}
          strokeWidth="2"
        />

        {/* Rack A1 */}
        <g
          className={onSelectRack ? 'cursor-pointer' : ''}
          onClick={() => handleRack('A1')}
        >
          <polygon
            points="-135,-36 -83,-65 -42,-42 -94,-13"
            fill={isLowAmber ? '#F5A524' : svg.rackPad}
            fillOpacity={isLowAmber ? '0.35' : svg.rackPadOpacity}
            stroke={selectedRackId === 'A1' ? '#FF6F61' : isLowAmber ? '#F5A524' : svg.rackStroke}
            strokeWidth={selectedRackId === 'A1' ? '2.5' : '1.5'}
          />
          <IsoBox
            x={-106}
            y={-58}
            w={20}
            h={11}
            d={22}
            top={isLowAmber ? '#F8BD5A' : '#D8A273'}
            left={isLowAmber ? '#F5A524' : '#C68B59'}
            right={isLowAmber ? '#CC810B' : '#99643A'}
          />
          {!isPostOrder && (
            <>
              <IsoBox x={-78} y={-72} w={20} h={11} d={22} />
              <IsoBox x={-106} y={-81} w={20} h={11} d={22} />
              <IsoBox x={-78} y={-95} w={20} h={11} d={22} />
            </>
          )}
        </g>

        {/* Rack A2 */}
        <g className={onSelectRack ? 'cursor-pointer' : ''} onClick={() => handleRack('A2')}>
          <IsoBox x={-24} y={-102} w={20} h={11} d={22} />
          <IsoBox x={4} y={-116} w={20} h={11} d={22} />
          <IsoBox x={-24} y={-125} w={20} h={11} d={22} />
        </g>

        {/* Rack A3 */}
        <g className={onSelectRack ? 'cursor-pointer' : ''} onClick={() => handleRack('A3')}>
          <IsoBox x={56} y={-146} w={20} h={11} d={22} />
          <IsoBox x={84} y={-160} w={20} h={11} d={22} />
          <IsoBox x={56} y={-169} w={20} h={11} d={22} />
          <IsoBox x={84} y={-183} w={20} h={11} d={22} />
        </g>

        {/* Rack B1 — Low stock amber */}
        <g className={onSelectRack ? 'cursor-pointer' : ''} onClick={() => handleRack('B1')}>
          <polygon
            points="-52,42 0,13 41,36 -11,65"
            fill="#F5A524"
            fillOpacity="0.28"
            stroke={selectedRackId === 'B1' ? '#FF6F61' : svg.lowPadStroke}
            strokeWidth="1.8"
          />
          <IsoBox x={-16} y={16} w={20} h={11} d={20} top="#F8BD5A" left="#F5A524" right="#CC810B" />
        </g>

        {/* Rack B2 */}
        <g className={onSelectRack ? 'cursor-pointer' : ''} onClick={() => handleRack('B2')}>
          <IsoBox x={54} y={-24} w={20} h={11} d={22} />
          <IsoBox x={82} y={-38} w={20} h={11} d={22} />
          <IsoBox x={54} y={-47} w={20} h={11} d={22} />
        </g>

        {/* Rack B3 */}
        <g className={onSelectRack ? 'cursor-pointer' : ''} onClick={() => handleRack('B3')}>
          <IsoBox x={-100} y={-16} w={20} h={11} d={22} />
          <IsoBox x={-72} y={-30} w={20} h={11} d={22} />
        </g>

        {/* Transit carton */}
        {stepIndex === 1 && variant === 'story' && (
          <g>
            <path d="M-85,-32 Q10,-25 110,16" fill="none" stroke="#FF6F61" strokeWidth="2" strokeDasharray="5 4" />
            <IsoBox x={15} y={-24} w={21} h={12} d={22} top="#DFAA7B" left="#C68B59" right="#9E6A3D" />
          </g>
        )}

        {isFulfilled && (
          <g>
            <IsoBox x={142} y={14} w={22} h={12} d={24} top="#DFAA7B" left="#C68B59" right="#9E6A3D" />
            <circle cx={142} cy={14} r={5} fill="#1F9D6B" />
          </g>
        )}

        {/* Invoice slip */}
        {isInvoiceOut && (
          <g transform="translate(168, -96)">
            <rect width="74" height="90" rx="7" fill="#FFFBF3" stroke="#D9CBB0" strokeWidth="1.5" />
            <rect x="10" y="13" width="32" height="6" rx="2" fill="#B8382B" />
            <rect x="10" y="27" width="54" height="4" rx="2" fill="#D9CBB0" />
            <rect x="10" y="37" width="46" height="4" rx="2" fill="#D9CBB0" />
            <rect x="10" y="47" width="50" height="4" rx="2" fill="#D9CBB0" />
            <line x1="10" y1="60" x2="64" y2="60" stroke="#EADCC3" strokeWidth="1" />
            <rect x="10" y="68" width="34" height="7" rx="2" fill="#050E1C" />
            <circle cx="60" cy="71" r="6" fill="#1F9D6B" />
          </g>
        )}

        {/* Amber alert dot */}
        {isLowAmber && (
          <g transform="translate(-106, -90)">
            <circle r="10" fill="#F5A524" />
            <rect x="-1.5" y="-5" width="3" height="6" rx="1.5" fill="#050E1C" />
            <circle cy="4" r="1.6" fill="#050E1C" />
          </g>
        )}
      </g>
    </svg>
  );
}
