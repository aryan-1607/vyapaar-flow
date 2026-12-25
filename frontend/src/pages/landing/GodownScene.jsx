import { Component, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows } from '@react-three/drei';
import * as THREE from 'three';
import { GODOWN_PALETTES, GODOWN_RACKS, STORY_STEPS, VF_COLORS } from './godownData';
import { GodownFallbackSvg } from './GodownFallbackSvg';
import { useTheme } from '../../theme/ThemeContext';

class CanvasErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed) return this.props.fallback;
    return this.props.children;
  }
}

const DISPATCH_POS = new THREE.Vector3(2.85, 0.28, 0.35);
const PICK_START_POS = new THREE.Vector3(-2.6, 0.72, -1.6);

// Step spotlight target positions on the warehouse floor
const STEP_BEAM_TARGETS = [
  [-2.4, 0.4, -1.3], // 01: Take the order (Rack A1)
  [0.2, 0.5, -0.5],  // 02: Update stock (carton moving across aisle)
  [2.9, 0.5, 0.2],   // 03: Send invoice (Dispatch bay + invoice)
  [-2.4, 0.4, 1.2],  // 04: Reorder in time (Low-stock Rack B1)
];

const SLOT_OFFSETS = [];
for (let layer = 0; layer < 2; layer += 1) {
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < 2; col += 1) {
      SLOT_OFFSETS.push([
        (col - 0.5) * 0.62,
        0.34 + layer * 0.56,
        (row - 0.5) * 0.56,
      ]);
    }
  }
}

function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

function easeInOutQuad(t) {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

function InstancedCartons({
  isPostOrder,
  lowAmberA1,
  hoveredRackId,
  selectedRackId,
  onSelectRack,
  onHoverRack,
}) {
  const meshRef = useRef(null);
  const tapeRef = useRef(null);

  const { slots, count } = useMemo(() => {
    const list = [];
    GODOWN_RACKS.forEach((rack) => {
      const targetCount = rack.isHeroTarget && isPostOrder ? rack.postCount : rack.baseCount;
      SLOT_OFFSETS.forEach((offset, idx) => {
        if (idx < targetCount) {
          list.push({
            rack,
            rackId: rack.id,
            x: rack.position[0] + offset[0],
            y: offset[1],
            z: rack.position[2] + offset[2],
            isLow: rack.id === 'B1' || (rack.id === 'A1' && lowAmberA1),
          });
        }
      });
    });
    return { slots: list, count: list.length };
  }, [isPostOrder, lowAmberA1]);

  useEffect(() => {
    const mesh = meshRef.current;
    const tape = tapeRef.current;
    if (!mesh || !tape) return;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    slots.forEach((slot, i) => {
      dummy.position.set(slot.x, slot.y, slot.z);
      dummy.rotation.set(0, 0, 0);
      const isSelected = selectedRackId === slot.rackId;
      const isHovered = hoveredRackId === slot.rackId;
      const scale = isSelected ? 1.05 : isHovered ? 1.02 : 1;
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(slot.x, slot.y + 0.255 * scale, slot.z);
      dummy.scale.set(scale, 1, scale);
      dummy.updateMatrix();
      tape.setMatrixAt(i, dummy.matrix);

      if (slot.isLow) {
        color.set(VF_COLORS.amber);
      } else if (isSelected) {
        color.set('#E2AC7B');
      } else {
        color.set(VF_COLORS.carton);
        if (i % 3 === 1) color.offsetHSL(0, 0.02, 0.04);
        if (i % 3 === 2) color.offsetHSL(0, -0.02, -0.04);
      }
      mesh.setColorAt(i, color);
    });

    mesh.instanceMatrix.needsUpdate = true;
    tape.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [slots, selectedRackId, hoveredRackId]);

  return (
    <group>
      <instancedMesh
        ref={meshRef}
        key={`cartons-${count}`}
        args={[null, null, count]}
        castShadow
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          const slot = slots[e.instanceId];
          if (slot && onSelectRack) onSelectRack(slot.rack);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          const slot = slots[e.instanceId];
          if (slot && onHoverRack) onHoverRack(slot.rackId);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          if (onHoverRack) onHoverRack(null);
          document.body.style.cursor = 'auto';
        }}
      >
        <boxGeometry args={[0.52, 0.5, 0.48]} />
        <meshStandardMaterial roughness={0.72} metalness={0.05} />
      </instancedMesh>
      <instancedMesh
        ref={tapeRef}
        key={`tape-${count}`}
        args={[null, null, count]}
        raycast={() => null}
      >
        <boxGeometry args={[0.53, 0.014, 0.1]} />
        <meshStandardMaterial color="#E6CBA8" roughness={0.85} metalness={0} />
      </instancedMesh>
    </group>
  );
}

function SteelRackFrame({ rack, isLow, isHighlighted, isSelected, isHovered, onSelect, onHover, palette }) {
  const [x, , z] = rack.position;
  const frameColor = palette.frame;
  const shelfColor = isLow
    ? VF_COLORS.amber
    : isSelected || isHighlighted
      ? '#FF6F61'
      : palette.shelf;

  const w = 1.56;
  const d = 1.42;
  const h = 1.48;

  return (
    <group
      position={[x, 0, z]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(rack);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(rack.id);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        onHover(null);
        document.body.style.cursor = 'auto';
      }}
    >
      <mesh position={[0, 0.04, 0]} receiveShadow>
        <boxGeometry args={[w + 0.08, 0.08, d + 0.08]} />
        <meshStandardMaterial
          color={shelfColor}
          roughness={0.62}
          metalness={0.14}
          emissive={isLow ? VF_COLORS.amber : isSelected || isHighlighted || isHovered ? '#FF6F61' : '#000000'}
          emissiveIntensity={isLow ? 0.35 : isSelected ? 0.38 : isHighlighted ? 0.25 : isHovered ? 0.16 : 0}
        />
      </mesh>

      {[
        [-w / 2, h / 2, -d / 2],
        [w / 2, h / 2, -d / 2],
        [-w / 2, h / 2, d / 2],
        [w / 2, h / 2, d / 2],
      ].map((pos, i) => (
        <mesh key={i} position={pos} castShadow>
          <boxGeometry args={[0.06, h, 0.06]} />
          <meshStandardMaterial color={frameColor} roughness={0.48} metalness={0.4} />
        </mesh>
      ))}

      <mesh position={[0, 0.64, -d / 2]}>
        <boxGeometry args={[w, 0.04, 0.04]} />
        <meshStandardMaterial color={frameColor} roughness={0.48} metalness={0.4} />
      </mesh>
      <mesh position={[0, 0.64, d / 2]}>
        <boxGeometry args={[w, 0.04, 0.04]} />
        <meshStandardMaterial color={frameColor} roughness={0.48} metalness={0.4} />
      </mesh>

      <mesh position={[0, h - 0.05, d / 2 + 0.02]}>
        <boxGeometry args={[w * 0.72, 0.07, 0.04]} />
        <meshStandardMaterial
          color={isLow ? VF_COLORS.amber : isSelected || isHighlighted ? '#FF6F61' : palette.shelfLabel}
          emissive={isLow ? VF_COLORS.amber : isSelected || isHighlighted ? '#FF6F61' : '#000000'}
          emissiveIntensity={isLow ? 0.55 : isSelected || isHighlighted ? 0.45 : 0}
        />
      </mesh>
    </group>
  );
}

function TorchSpotlight({ mode, activeStep, pointerRef, isTouch, reducedMotion, palette }) {
  const lightRef = useRef(null);
  const targetObj = useMemo(() => new THREE.Object3D(), []);
  const { scene } = useThree();
  const desiredTarget = useRef(new THREE.Vector3(0.2, 0.35, -0.2));

  useEffect(() => {
    scene.add(targetObj);
    return () => {
      scene.remove(targetObj);
    };
  }, [scene, targetObj]);

  useFrame(({ clock }) => {
    const light = lightRef.current;
    if (!light) return;

    if (mode === 'story') {
      const coords = STEP_BEAM_TARGETS[activeStep] || STEP_BEAM_TARGETS[0];
      desiredTarget.current.set(coords[0], coords[1], coords[2]);
    } else if (reducedMotion) {
      desiredTarget.current.set(-0.4, 0.35, -0.2);
    } else if (isTouch) {
      const t = clock.getElapsedTime() * 0.38;
      desiredTarget.current.set(Math.sin(t) * 2.5, 0.35, Math.sin(t * 0.75) * 1.35);
    } else {
      const px = pointerRef.current?.x ?? 0.12;
      const py = pointerRef.current?.y ?? -0.1;
      desiredTarget.current.set(px * 3.8, 0.35, py * 2.4);
    }

    targetObj.position.lerp(desiredTarget.current, reducedMotion ? 1 : 0.085);
    light.position.set(targetObj.position.x + 1.8, 7.6, targetObj.position.z + 2.1);
    light.target = targetObj;
  });

  return (
    <spotLight
      ref={lightRef}
      position={[2, 7.6, 2]}
      color={palette.torchColor}
      intensity={palette.torchIntensity}
      angle={0.58}
      penumbra={0.72}
      distance={22}
      decay={1.4}
      castShadow
      shadow-mapSize={[1024, 1024]}
      shadow-bias={-0.0005}
    />
  );
}

function LowStockBeacon({ position, visible }) {
  const ref = useRef(null);
  useFrame(({ clock }) => {
    if (!ref.current || !visible) return;
    const t = clock.getElapsedTime();
    ref.current.position.y = 1.86 + Math.sin(t * 3.2) * 0.07;
  });
  if (!visible) return null;
  return (
    <mesh ref={ref} position={[position[0], 1.86, position[2]]}>
      <octahedronGeometry args={[0.16, 0]} />
      <meshStandardMaterial
        color={VF_COLORS.amber}
        emissive={VF_COLORS.amber}
        emissiveIntensity={0.85}
        roughness={0.28}
      />
    </mesh>
  );
}

function InvoiceSlip({ progress }) {
  const groupRef = useRef(null);
  useFrame(() => {
    if (!groupRef.current) return;
    const eased = easeOutCubic(Math.min(1, Math.max(0, progress.current)));
    groupRef.current.visible = eased > 0.02;
    groupRef.current.position.set(2.95, 1.05 + eased * 0.72, 0.35);
    groupRef.current.scale.setScalar(0.4 + eased * 0.6);
    groupRef.current.rotation.y = -0.35;
    groupRef.current.rotation.x = -0.18;
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh castShadow>
        <boxGeometry args={[0.92, 1.18, 0.04]} />
        <meshStandardMaterial color="#FFFBF3" roughness={0.62} />
      </mesh>
      <mesh position={[-0.14, 0.4, 0.028]}>
        <boxGeometry args={[0.42, 0.1, 0.01]} />
        <meshStandardMaterial color="#B8382B" roughness={0.4} />
      </mesh>
      {[0.18, 0.02, -0.14].map((y, idx) => (
        <mesh key={idx} position={[0, y, 0.026]}>
          <boxGeometry args={[0.68 - idx * 0.08, 0.045, 0.01]} />
          <meshStandardMaterial color="#D9CBB0" roughness={0.8} />
        </mesh>
      ))}
      <mesh position={[-0.12, -0.38, 0.026]}>
        <boxGeometry args={[0.44, 0.09, 0.01]} />
        <meshStandardMaterial color="#050E1C" roughness={0.5} />
      </mesh>
      <mesh position={[0.26, -0.38, 0.032]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.09, 0.09, 0.02, 16]} />
        <meshStandardMaterial color={VF_COLORS.green} emissive={VF_COLORS.green} emissiveIntensity={0.35} />
      </mesh>
    </group>
  );
}

function GodownWorld({
  mode,
  playTrigger,
  activeStep,
  onPhaseChange,
  selectedRackId,
  onSelectRack,
  pointerRef,
  isTouch,
  reducedMotion,
  palette,
}) {
  const movingCartonRef = useRef(null);
  const settledCartonRef = useRef(null);
  const invoiceProgress = useRef(0);
  const elapsedRef = useRef(0);
  const lastPhaseRef = useRef(-1);
  const { camera, size } = useThree();
  const widthScale = Math.min(1.06, Math.max(0.58, size.width / 680));

  const [hoveredRackId, setHoveredRackId] = useState(null);
  const [heroPostOrder, setHeroPostOrder] = useState(false);
  const [heroInvoiceReady, setHeroInvoiceReady] = useState(false);
  const [heroLowA1, setHeroLowA1] = useState(false);

  useEffect(() => {
    camera.zoom = 52 * widthScale;
    camera.updateProjectionMatrix();
  }, [widthScale, camera]);

  useEffect(() => {
    if (mode !== 'hero') return;
    elapsedRef.current = 0;
    lastPhaseRef.current = -1;
    setHeroPostOrder(false);
    setHeroInvoiceReady(false);
    setHeroLowA1(false);
    invoiceProgress.current = 0;
  }, [mode, playTrigger]);

  const storyConfig = STORY_STEPS[activeStep] || STORY_STEPS[0];
  const isPostOrder = mode === 'hero' ? heroPostOrder : activeStep >= 1;
  const isDispatched = mode === 'hero' ? heroInvoiceReady : storyConfig.dispatched;
  const isLowA1 = mode === 'hero' ? heroLowA1 : activeStep >= 3;

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);

    if (mode === 'hero') {
      elapsedRef.current += delta;
      const t = elapsedRef.current;

      let phase = 1;
      if (t >= 0.8 && t < 3.4) phase = 2;
      else if (t >= 3.4 && t < 4.6) phase = 3;
      else if (t >= 4.6) phase = 4;

      if (phase !== lastPhaseRef.current) {
        lastPhaseRef.current = phase;
        if (onPhaseChange) onPhaseChange(phase);
        if (phase >= 2) setHeroPostOrder(true);
        if (phase >= 3) setHeroInvoiceReady(true);
        if (phase >= 4) setHeroLowA1(true);
      }

      if (movingCartonRef.current) {
        if (t >= 0.8 && t < 3.4) {
          const p = easeInOutQuad((t - 0.8) / 2.6);
          const x = THREE.MathUtils.lerp(PICK_START_POS.x, DISPATCH_POS.x, p);
          const z = THREE.MathUtils.lerp(PICK_START_POS.z, DISPATCH_POS.z, p);
          const y = THREE.MathUtils.lerp(0.65, 0.36, p) + Math.sin(p * Math.PI) * 1.15;
          movingCartonRef.current.visible = true;
          movingCartonRef.current.position.set(x, y, z);
          movingCartonRef.current.rotation.y = p * Math.PI * 0.5;
        } else {
          movingCartonRef.current.visible = false;
        }
      }
      if (settledCartonRef.current) settledCartonRef.current.visible = t >= 3.4;
      invoiceProgress.current = t >= 3.4 ? Math.min(1, (t - 3.4) / 0.9) : 0;
    } else {
      if (movingCartonRef.current) {
        if (storyConfig.showCartonMoving && !reducedMotion) {
          const loopP = (clock.getElapsedTime() * 0.42) % 1;
          const p = easeInOutQuad(loopP);
          movingCartonRef.current.visible = true;
          movingCartonRef.current.position.set(
            THREE.MathUtils.lerp(PICK_START_POS.x, DISPATCH_POS.x, p),
            THREE.MathUtils.lerp(0.65, 0.36, p) + Math.sin(p * Math.PI) * 1.1,
            THREE.MathUtils.lerp(PICK_START_POS.z, DISPATCH_POS.z, p)
          );
          movingCartonRef.current.rotation.y = p * Math.PI * 0.5;
        } else {
          movingCartonRef.current.visible = false;
        }
      }
      if (settledCartonRef.current) settledCartonRef.current.visible = storyConfig.dispatched;
      const targetInv = storyConfig.showInvoice ? 1 : 0;
      invoiceProgress.current = THREE.MathUtils.lerp(invoiceProgress.current, targetInv, 0.09);
    }
  });

  return (
    <group position={[0, -0.35, 0]}>
      {/* Theme-aware ambient + directional light */}
      <ambientLight intensity={palette.ambientIntensity} color={palette.ambientColor} />
      <directionalLight
        position={[-6, 9, -6]}
        intensity={palette.directionalIntensity}
        color={palette.directionalColor}
      />

      {/* Moving torch spotlight */}
      <TorchSpotlight
        mode={mode}
        activeStep={activeStep}
        pointerRef={pointerRef}
        isTouch={isTouch}
        reducedMotion={reducedMotion}
        palette={palette}
      />

      {/* Theme-aware concrete floor slab */}
      <mesh position={[0, -0.22, 0]} receiveShadow>
        <boxGeometry args={[9.2, 0.44, 6.2]} />
        <meshStandardMaterial color={palette.floorTop} roughness={0.86} metalness={0.08} />
      </mesh>
      <mesh position={[0, -0.42, 0]}>
        <boxGeometry args={[9.24, 0.08, 6.24]} />
        <meshStandardMaterial color={palette.floorUnder} roughness={0.9} />
      </mesh>

      {/* Floor aisle line */}
      <mesh position={[-0.4, 0.005, -0.15]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[6.4, 0.06]} />
        <meshStandardMaterial color={palette.aisleLine} roughness={1} />
      </mesh>

      {/* Dispatch bay pad */}
      <mesh position={[2.95, 0.02, 0.35]} receiveShadow>
        <boxGeometry args={[1.6, 0.04, 1.6]} />
        <meshStandardMaterial
          color={isDispatched ? VF_COLORS.green : palette.bayIdle}
          roughness={0.55}
          emissive={isDispatched ? VF_COLORS.green : '#000000'}
          emissiveIntensity={isDispatched ? 0.38 : 0}
        />
      </mesh>

      {/* Dispatch terminal */}
      <mesh position={[3.45, 0.45, -0.7]} castShadow receiveShadow>
        <boxGeometry args={[0.72, 0.9, 0.48]} />
        <meshStandardMaterial color={palette.terminal} roughness={0.6} metalness={0.25} />
      </mesh>
      <mesh position={[3.45, 0.96, -0.7]} castShadow>
        <boxGeometry args={[0.56, 0.34, 0.05]} />
        <meshStandardMaterial color="#FF6F61" emissive="#FF6F61" emissiveIntensity={0.45} />
      </mesh>

      {/* 6 steel racks */}
      {GODOWN_RACKS.map((rack) => {
        const isLow = rack.id === 'B1' || (rack.id === 'A1' && isLowA1);
        const isHighlighted = mode === 'story' && storyConfig.highlightRack === rack.id;
        return (
          <SteelRackFrame
            key={rack.id}
            rack={rack}
            isLow={isLow}
            isHighlighted={isHighlighted}
            isSelected={selectedRackId === rack.id}
            isHovered={hoveredRackId === rack.id}
            onSelect={onSelectRack}
            onHover={setHoveredRackId}
            palette={palette}
          />
        );
      })}

      {/* Instanced carton boxes */}
      <InstancedCartons
        isPostOrder={isPostOrder}
        lowAmberA1={isLowA1}
        hoveredRackId={hoveredRackId}
        selectedRackId={selectedRackId}
        onSelectRack={onSelectRack}
        onHoverRack={setHoveredRackId}
      />

      <LowStockBeacon position={GODOWN_RACKS[0].position} visible={isLowA1} />
      <LowStockBeacon position={GODOWN_RACKS[3].position} visible />

      {/* Moving carton */}
      <mesh ref={movingCartonRef} visible={false} castShadow>
        <boxGeometry args={[0.56, 0.54, 0.52]} />
        <meshStandardMaterial color={VF_COLORS.cartonTop} roughness={0.72} />
      </mesh>

      {/* Settled fulfilled carton */}
      <group ref={settledCartonRef} position={[2.95, 0.34, 0.35]} visible={false}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.62, 0.58, 0.58]} />
          <meshStandardMaterial color={VF_COLORS.carton} roughness={0.75} />
        </mesh>
        <mesh position={[0.16, 0.06, 0.295]}>
          <boxGeometry args={[0.18, 0.12, 0.01]} />
          <meshStandardMaterial color={VF_COLORS.green} emissive={VF_COLORS.green} emissiveIntensity={0.35} />
        </mesh>
      </group>

      <InvoiceSlip progress={invoiceProgress} />

      <ContactShadows
        key={`shadows-${palette.mode}`}
        position={[0, -0.46, 0]}
        opacity={palette.shadowOpacity}
        scale={16}
        blur={2.6}
        far={5}
        frames={1}
        color={palette.shadowColor}
      />
    </group>
  );
}

export function GodownScene({
  mode = 'hero',
  playTrigger = 0,
  activeStep = 0,
  onPhaseChange = null,
  selectedRackId = null,
  onSelectRack = () => {},
  className = '',
  ariaLabel,
}) {
  const { isDark } = useTheme();
  const palette = GODOWN_PALETTES[isDark ? 'dark' : 'light'];
  const resolvedAriaLabel =
    ariaLabel ||
    (isDark
      ? 'Interactive dark-navy 3D godown lit by a spotlight following your pointer.'
      : 'Interactive sunlit 3D godown in warm cream tones lit by a soft spotlight following your pointer.');
  const containerRef = useRef(null);
  const pointerRef = useRef({ x: 0.1, y: -0.08 });
  const [inView, setInView] = useState(true);
  const [contextLost, setContextLost] = useState(false);
  const [isTouch, setIsTouch] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    setIsTouch(window.matchMedia('(pointer: coarse)').matches);
    setReducedMotion(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]) setInView(entries[0].isIntersecting);
      },
      { threshold: 0.08 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const handlePointerMove = (e) => {
    if (reducedMotion) return;
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointerRef.current = {
      x: ((e.clientX - rect.left) / rect.width - 0.5) * 2,
      y: ((e.clientY - rect.top) / rect.height - 0.5) * 2,
    };
  };

  const fallback = (
    <GodownFallbackSvg
      variant={mode === 'hero' ? 'hero' : 'story'}
      stepIndex={activeStep}
      selectedRackId={selectedRackId}
      onSelectRack={onSelectRack}
      ariaLabel={resolvedAriaLabel}
    />
  );

  if (contextLost) {
    return (
      <div className={`relative h-full w-full ${className}`} role="img" aria-label={resolvedAriaLabel}>
        {fallback}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      className={`relative h-full w-full ${className}`}
      role="img"
      aria-label={resolvedAriaLabel}
    >
      <CanvasErrorBoundary fallback={fallback}>
        <Canvas
          orthographic
          shadows="percentage"
          dpr={[1, 1.5]}
          frameloop={inView ? 'always' : 'demand'}
          camera={{ position: [9, 8.2, 9.5], zoom: 52, near: 0.1, far: 100 }}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
          onCreated={({ gl, camera }) => {
            camera.lookAt(0, 0.3, -0.1);
            gl.domElement.addEventListener('webglcontextlost', (e) => {
              e.preventDefault();
              setContextLost(true);
            });
          }}
        >
          <GodownWorld
            mode={mode}
            playTrigger={playTrigger}
            activeStep={activeStep}
            onPhaseChange={onPhaseChange}
            selectedRackId={selectedRackId}
            onSelectRack={onSelectRack}
            pointerRef={pointerRef}
            isTouch={isTouch}
            reducedMotion={reducedMotion}
            palette={palette}
          />
        </Canvas>
      </CanvasErrorBoundary>
    </div>
  );
}
