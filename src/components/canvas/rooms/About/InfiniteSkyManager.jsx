/* eslint-disable react-refresh/only-export-components -- context/hook helpers are intentionally co-located with the component */
import { forwardRef, useState, useRef, useEffect } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { Text, PositionalAudio } from '@react-three/drei';
import * as THREE from 'three';
import gsap from 'gsap';
import SkyChunk, { CHUNK_LENGTH, ROOM_Z } from './SkyChunk';
import { useScene } from '../../../../context/SceneContext';
import '../../shaders/RevealBasicMaterial'; // Registers brush-stroke reveal for BasicMaterial
import { ABOUT_SKILLS } from '../../../../config/aboutSkills';
import { isTouchDevice } from '../../../../utils/deviceDetect';

// Scratch vector for measuring the Skills group in camera space
const _tempVec3 = new THREE.Vector3();

/**
 * InfiniteSkyManager Component
 * 
 * Manages dynamic generation/removal of sky chunks for infinite scroll.
 * World group moves with scroll, chunks stay at fixed positions relative to group.
 * Includes Story Milestones that loop with the content!
 */

import { useAudio } from '../../../../context/AudioManager';

export const BALLOON_AUDIO_SETTINGS = {
    volume: 1.0,
    distance: 2,
    rolloff: 2
};

/**
 * Reusable Button Component with Hover Effect + Brush-Stroke Reveal
 */
const AwardButton = ({ onClick, texture, paintedTexture, width, height, position, onHoverChange }) => {
    const isTouch = isTouchDevice();
    const meshRef = useRef();
    const buttonRevealRef = useRef(); // RevealBasicMaterial ref for button sketch
    const paintedRef = useRef(); // Painted button mesh visibility
    const hideDelayRef = useRef(); // Track pending gsap.delayedCall
    const [hovered, setHovered] = useState(false);

    useFrame((state, delta) => {
        if (meshRef.current) {
            // Smoothly lerp scale based on hover state
            const targetScale = hovered ? 1.05 : 1.0;
            const lerpFactor = 10 * delta;

            meshRef.current.scale.x = THREE.MathUtils.lerp(meshRef.current.scale.x, targetScale, lerpFactor);
            meshRef.current.scale.y = THREE.MathUtils.lerp(meshRef.current.scale.y, targetScale, lerpFactor);
            meshRef.current.scale.z = THREE.MathUtils.lerp(meshRef.current.scale.z, targetScale, lerpFactor);
        }
    });

    const handlePointerOver = () => {
        if (isTouch) return;
        setHovered(true);
        document.body.style.cursor = 'pointer';
        onHoverChange?.(true);

        // Brush-stroke reveal button
        if (buttonRevealRef.current) {
            gsap.to(buttonRevealRef.current, {
                uProgress: 1.0,
                duration: 0.8,
                ease: 'power2.out',
                overwrite: true
            });
        }
        if (hideDelayRef.current) hideDelayRef.current.kill();
        if (paintedRef.current) {
            paintedRef.current.visible = true;
            if (paintedRef.current.material) paintedRef.current.material.opacity = 1;
        }
    };

    const handlePointerOut = () => {
        if (isTouch) return;
        setHovered(false);
        document.body.style.cursor = 'auto';
        onHoverChange?.(false);

        // Reverse reveal
        if (buttonRevealRef.current) {
            gsap.to(buttonRevealRef.current, {
                uProgress: 0.0,
                duration: 0.5,
                ease: 'power2.out',
                overwrite: true
            });
        }
        hideDelayRef.current = gsap.delayedCall(0.55, () => {
            if (paintedRef.current && paintedRef.current.material) {
                paintedRef.current.material.opacity = 0;
            }
        });
    };

    return (
        <group ref={meshRef} position={position}>
            {/* Painted button (behind) - hidden until hover */}
            <mesh ref={paintedRef} position={[0, 0, -0.001]} visible={true}>
                <planeGeometry args={[width, height]} />
                <meshBasicMaterial color="#e0e0e0"
                    map={paintedTexture}
                    transparent
                    opacity={0}
                    side={THREE.DoubleSide}
                    alphaTest={0.5}
                    depthWrite={false}
                />
            </mesh>
            {/* Sketch button (front) with reveal */}
            <mesh
                onClick={onClick}
                onPointerOver={handlePointerOver}
                onPointerOut={handlePointerOut}
            >
                <planeGeometry args={[width, height]} />
                <revealBasicMaterial
                    ref={buttonRevealRef}
                    map={texture}
                    transparent
                    side={THREE.DoubleSide}
                    alphaTest={0.1}
                    depthWrite={false}
                    uProgress={0.0}
                />
            </mesh>
            <Text
                position={[0, 0, 0.05]}
                fontSize={0.25}
                color="#1a1a1a"
                anchorX="center"
                anchorY="middle"
                font="/fonts/CabinSketch-Bold.ttf"
            >
                VIEW
            </Text>
        </group>
    );
};

// Story milestones configuration
// Keep one sky chunk between Intro, Journey and Skills, including across the loop.
const INTRO_DISTANCE = 15;
const JOURNEY_DISTANCE = INTRO_DISTANCE + CHUNK_LENGTH;
const SKILLS_DISTANCE = JOURNEY_DISTANCE + CHUNK_LENGTH;
const STORY_CYCLE_LENGTH = 3 * CHUNK_LENGTH;

// === TWARDA LINIA ZANIKANIA DLA MILESTONES (WORLD SPACE) ===
// Pokój About jest na Z = -25, więc -25 to drzwi pokoju
// -27 = 2 metry za drzwiami (w głąb pokoju) - musi matchować CORRIDOR_CLIP_Z w SkyChunk
const MILESTONE_CORRIDOR_CLIP_Z = -8.0;

const InfiniteSkyManager = ({ scrollProgressRef }) => {
    // PRE-CALCULATED FOR scrolProgress = 0
    // currentChunk = floor(0/40) = 0 -> [-1, 0, 1, 2]
    const [activeChunks, setActiveChunks] = useState([-1, 0, 1, 2]);
    // currentStoryCycle = floor(0/STORY_CYCLE_LENGTH) = 0 -> [-1, 0, 1]
    const [activeStoryCycles, setActiveStoryCycles] = useState([-1, 0, 1]);
    const worldRef = useRef();

    // Track current chunk for recycling
    const getCurrentChunk = (worldZ) => {
        return Math.floor(worldZ / CHUNK_LENGTH);
    };

    // Track current story cycle
    const getCurrentStoryCycle = (worldZ) => {
        return Math.floor(worldZ / STORY_CYCLE_LENGTH);
    };

    // Update chunks based on world position
    useFrame(() => {
        if (!worldRef.current) return;

        const scrollProgress = scrollProgressRef?.current || 0;

        // Move world directly
        worldRef.current.position.z = scrollProgress;

        // Figure out which chunk we're in
        const currentChunk = getCurrentChunk(scrollProgress);
        const shouldBeActiveChunks = [
            currentChunk - 1,
            currentChunk,
            currentChunk + 1,
            currentChunk + 2,
        ];

        const chunksNeedUpdate = shouldBeActiveChunks.some(c => !activeChunks.includes(c)) ||
            activeChunks.some(c => !shouldBeActiveChunks.includes(c));

        if (chunksNeedUpdate) {
            setActiveChunks(shouldBeActiveChunks);
        }

        // Update story cycles
        const currentStoryCycle = getCurrentStoryCycle(scrollProgress);
        const shouldBeActiveCycles = [
            currentStoryCycle - 1,
            currentStoryCycle,
            currentStoryCycle + 1,
        ];

        const cyclesNeedUpdate = shouldBeActiveCycles.some(c => !activeStoryCycles.includes(c)) ||
            activeStoryCycles.some(c => !shouldBeActiveCycles.includes(c));

        if (cyclesNeedUpdate) {
            setActiveStoryCycles(shouldBeActiveCycles);
        }
    });

    return (
        <group ref={worldRef}>
            {/* === SKY CHUNKS WITH CLOUDS === */}
            {activeChunks.map((chunkIndex) => (
                <SkyChunk
                    key={`sky-chunk-${chunkIndex}`}
                    chunkIndex={chunkIndex}
                    seed={42}
                    scrollProgressRef={scrollProgressRef}
                />
            ))}

            {/* === STORY MILESTONES === */}
            {activeStoryCycles.map((cycleIndex) => (
                <group key={`story-cycle-${cycleIndex}`}>
                    {/* === INTRO MILESTONE === */}
                    <IntroMilestone
                        z={-(cycleIndex * STORY_CYCLE_LENGTH + INTRO_DISTANCE)}
                        scrollProgressRef={scrollProgressRef}
                    />

                    {/* === JOURNEY MILESTONE === */}
                    <JourneyMilestone
                        z={-(cycleIndex * STORY_CYCLE_LENGTH + JOURNEY_DISTANCE)}
                        scrollProgressRef={scrollProgressRef}
                    />

                    {/* === SKILLS MILESTONE === */}

                    <SkillsMilestone
                        z={-(cycleIndex * STORY_CYCLE_LENGTH + SKILLS_DISTANCE)}
                        scrollProgressRef={scrollProgressRef}
                    />
                </group>
            ))}
        </group>
    );
};

/**
 * INTRO Milestone - Special detailed layout
 * Elements spread apart as they approach camera
 */
const IntroMilestone = ({ z, scrollProgressRef }) => {
    // Load avatar texture
    const avatarTexture = useLoader(THREE.TextureLoader, '/textures/about/awatarnachmurce.webp');
    const height = useThree(state => state.size.height);
    const textScale = Math.min(1.55, Math.max(1, 850 / height));

    // Refs for all animated elements
    const groupRef = useRef();
    const titleRef = useRef();
    const avatarRef = useRef();
    const motto1Ref = useRef();
    const motto2Ref = useRef();

    // Base positions
    const baseY = 2;

    // Calculate aspect ratio
    // LEGACY FIX: Use original dimensions (2816x1536) to prevent stretching
    const legacyAspectRatio = 2816 / 1536; 
    const avatarWidth = 6; // Zwiększony rozmiar awatara na chmurce
    const avatarHeight = avatarWidth / legacyAspectRatio;

    // Animation: floating + spread apart when close
    useFrame((state) => {
        if (!groupRef.current) return;

        const time = state.clock.elapsedTime;

        // === TWARDA LINIA CLIP (RĘCZNE OBLICZENIE WORLD Z) ===
        // worldZ = pokój(-25) + scrollProgress + lokalna pozycja milestone
        const scrollProgress = scrollProgressRef?.current || 0;
        const worldZ = ROOM_Z + scrollProgress + z;
        groupRef.current.visible = worldZ < MILESTONE_CORRIDOR_CLIP_Z;

        // Skip rest if not visible
        if (!groupRef.current.visible) return;

        // FIX: Use consistent distance based on scrollProgress + offset
        // This ensures animations work IDENTICALLY regardless of chunk/camera position
        // Base Start Z (-15) + Scroll (0) - Offset (55) = -70 (Matches "Working" Chunk 0 feel)
        const distanceZ = z + scrollProgress - 55;

        // Spread effect: starts at z = -25, full spread at z = -5
        // This makes elements spread BEFORE they reach the camera
        // === EDYTUJ TUTAJ (INTRO) ===
        // Zwiększ różnicę między Start a End, żeby animacja była wolniejsza
        const spreadStart = -70; // Startuje wcześniej
        const spreadEnd = -50;   // Kończy później
        let spreadFactor = 0;

        if (distanceZ > spreadStart && distanceZ < spreadEnd) {
            // Calculate spread: 0 at spreadStart, 1 at spreadEnd
            spreadFactor = (distanceZ - spreadStart) / (spreadEnd - spreadStart);
            spreadFactor = Math.min(1, Math.max(0, spreadFactor));
            // Ease out for smoother animation
            spreadFactor = spreadFactor * spreadFactor;
        } else if (distanceZ >= spreadEnd) {
            spreadFactor = 1;
        }

        // Apply spread to elements (move left/right) - MORE AGGRESSIVE
        const maxSpread = 15; // How far elements spread (increased!)

        if (titleRef.current) {
            titleRef.current.position.x = -spreadFactor * maxSpread * 0.8;
        }
        if (avatarRef.current) {
            // Avatar: floating + spread upward
            avatarRef.current.position.y = baseY + Math.sin(time * 0.8) * 0.15 + spreadFactor * 3;
            avatarRef.current.position.x = -spreadFactor * maxSpread * 0.3;
        }
        if (motto1Ref.current) {
            motto1Ref.current.position.x = spreadFactor * maxSpread * 0.7;
        }
        if (motto2Ref.current) {
            motto2Ref.current.position.x = -spreadFactor * maxSpread * 0.5;
        }
    });

    return (
        <group ref={groupRef} position={[0, 0, z]}>
            {/* Main title - Name (spreads left) */}
            <Text
                ref={titleRef}
                position={[0, 5, 0.1]}
                fontSize={0.8 * textScale}
                color="#1a1a1a"
                anchorX="center"
                anchorY="middle"
                font="/fonts/RubikScribble-Regular.ttf"
            >
                Gorla Sudharshan
            </Text>

            {/* Avatar on cloud - floating + spreads up-left */}
            <mesh ref={avatarRef} position={[0, baseY, 0]}>
                <planeGeometry args={[avatarWidth, avatarHeight]} />
                <meshBasicMaterial color="#e0e0e0"
                    map={avatarTexture}
                    transparent
                    side={THREE.DoubleSide}
                    depthWrite={false}
                />
            </mesh>

            {/* Motto - Line 1 (spreads right) */}
            <Text
                ref={motto1Ref}
                position={[0, -0.12, 0.1]}
                fontSize={0.36 * textScale}
                color="#555555"
                anchorX="center"
                anchorY="middle"
                font="/fonts/CabinSketch-Regular.ttf"
                fontStyle="italic"
            >
                Aspiring Data Analyst
            </Text>

            {/* Motto - Line 2 (spreads left) */}
            <Text
                ref={motto2Ref}
                position={[0, -0.12 - 0.52 * textScale, 0]}
                fontSize={0.36 * textScale}
                color="#555555"
                anchorX="center"
                anchorY="middle"
                font="/fonts/CabinSketch-Regular.ttf"
                fontStyle="italic"
            >
                and Data Engineer
            </Text>
        </group>
    );
};

/**
 * MOCK DATA FOR AWARDS
 */
const AWARDS_DATA = {
    featured: {
        id: 'award-featured',
        layout: 'certificate_grid',
        title: 'Featured Projects Collection',
        items: [
            { label: 'Featured - Awwwards', date: 'May 2025', image: '/textures/about/FEATURED.webp', url: 'https://awwwards.com' },
            { label: 'Featured - CSS Design Awards', date: 'June 2025', image: '/textures/about/FEATURED.webp', url: 'https://cssdesignawards.com' },
            { label: 'Featured - The FWA', date: 'July 2025', image: '/textures/about/FEATURED.webp', url: 'https://thefwa.com' },
            { label: 'Featured - Behance', date: 'August 2025', image: '/textures/about/FEATURED.webp', url: 'https://behance.net' },
        ],
        platformConfig: {
            label: 'HONOR',
            color: '#1a1a1a',
            icon: '⭐'
        }
    },
    sotd: {
        id: 'award-sotd',
        layout: 'certificate_grid',
        title: 'Site of the Day Awards',
        items: [
            { label: 'SOTD - GSAP', date: 'February 13, 2026', image: '/textures/about/SOTDAYYOUNGMULTIGSAP.webp', url: 'https://www.linkedin.com/posts/greensock_site-of-the-day-young-multi-this-immersive-activity-7427567524940017664-zU2n?utm_source=share&utm_medium=member_desktop&rcm=ACoAAE3TV6UBqXoaJXUN5-1s3ij6SQJwTRAcbCM' },
            { label: 'SOTD - CSS Winner', date: 'January 24, 2026', image: '/textures/about/SOTDAYYOUNGMULTICSSWINNER.webp', url: 'https://www.csswinner.com/details/young-multi-official-experience/19045' },
            { label: 'SOTD - Orpetron', date: 'January 29, 2026', image: '/textures/about/SOTDAYYOUNGMULTIORPETRON.webp', url: 'https://orpetron.com/sites/young-multi/' },
            { label: 'SOTD - Design Nominess', date: 'February 17, 2026', image: '/textures/about/SOTDAYYOUNGMULTIDESIGNNOMINESS.webp', url: 'https://www.designnominees.com/sites/young-multi' }
        ],
        platformConfig: {
            label: 'AWARD',
            color: '#1a1a1a',
            icon: '🏆'
        }
    },
    sotm: {
        id: 'award-sotm',
        layout: 'certificate_grid',
        title: 'Site of the Month Awards',
        items: [],
        platformConfig: {
            label: 'AWARD',
            color: '#1a1a1a',
            icon: '📅'
        }
    },
    other: {
        id: 'award-other',
        layout: 'certificate_grid',
        title: 'Other Awards',
        items: [],
        platformConfig: {
            label: 'PRESTIGE',
            color: '#1a1a1a',
            icon: '👑'
        }
    }
};

/**
 * AWARDS Milestone - Floating Cards
 * SOTY (center), SOTD, SOTM, Featured (behind)
 */
const AwardsMilestone = ({ z, scrollProgressRef }) => {
    const isTouch = isTouchDevice();
    const awardsData = AWARDS_DATA;

    useThree();
    const { openOverlay } = useScene();    const groupRef = useRef();
    const sotyRef = useRef();
    const sotdRef = useRef();
    const sotmRef = useRef();

    // Card reveal refs (driven by button hover)
    const sotdCardRevealRef = useRef();
    const sotdCardPaintedRef = useRef();
    const sotdHideDelayRef = useRef();
    const sotmCardRevealRef = useRef();
    const sotmCardPaintedRef = useRef();
    const sotmHideDelayRef = useRef();
    const sotyCardRevealRef = useRef();
    const sotyCardPaintedRef = useRef();
    const sotyHideDelayRef = useRef();

    // Load textures
    const sotyTexture = useLoader(THREE.TextureLoader, '/textures/about/SOTY.webp');
    const sotdTexture = useLoader(THREE.TextureLoader, '/textures/about/SOTD.webp');
    const sotmTexture = useLoader(THREE.TextureLoader, '/textures/about/SOTM.webp');
    const sotyPaintedTexture = useLoader(THREE.TextureLoader, isTouch ? '/textures/about/SOTY.webp' : '/textures/about/SOTY_painted.webp');
    const sotdPaintedTexture = useLoader(THREE.TextureLoader, isTouch ? '/textures/about/SOTD.webp' : '/textures/about/SOTD_painted.webp');
    const sotmPaintedTexture = useLoader(THREE.TextureLoader, isTouch ? '/textures/about/SOTM.webp' : '/textures/about/SOTM_painted.webp');
    const buttonTexture = useLoader(THREE.TextureLoader, '/textures/about/button.webp');
    const buttonPaintedTexture = useLoader(THREE.TextureLoader, isTouch ? '/textures/about/button.webp' : '/textures/about/button_painted.webp');

    // Color space fix
    sotyTexture.colorSpace = THREE.SRGBColorSpace;
    sotdTexture.colorSpace = THREE.SRGBColorSpace;
    sotmTexture.colorSpace = THREE.SRGBColorSpace;
    sotyPaintedTexture.colorSpace = THREE.SRGBColorSpace;
    sotdPaintedTexture.colorSpace = THREE.SRGBColorSpace;
    sotmPaintedTexture.colorSpace = THREE.SRGBColorSpace;
    buttonTexture.colorSpace = THREE.SRGBColorSpace;
    buttonPaintedTexture.colorSpace = THREE.SRGBColorSpace;

    // Calculate aspect ratios
    // LEGACY FIX: Use original dimensions for cards (2400x1760) and buttons (894x208)
    const cardLegacyAspect = 2400 / 1760;
    const buttonLegacyAspect = 894 / 208;

    // Base height for cards
    const cardHeight = 2.5;

    // Button dimensions
    const buttonHeight = 0.35;
    const buttonWidth = buttonHeight * buttonLegacyAspect;
    const buttonY = -cardHeight / 2 - buttonHeight / 2 + 0.5;

    // Card hover handler factory
    const makeCardHoverHandler = (revealRef, paintedRef, hideDelayRef) => (isHovered) => {
        if (isTouch) return;
        if (isHovered) {
            if (revealRef.current) {
                gsap.to(revealRef.current, {
                    uProgress: 1.0,
                    duration: 0.8,
                    ease: 'power2.out',
                    overwrite: true
                });
            }
            if (hideDelayRef.current) hideDelayRef.current.kill();
            if (paintedRef.current) {
                paintedRef.current.visible = true;
                if (paintedRef.current.material) paintedRef.current.material.opacity = 1;
            }
        } else {
            if (revealRef.current) {
                gsap.to(revealRef.current, {
                    uProgress: 0.0,
                    duration: 0.5,
                    ease: 'power2.out',
                    overwrite: true
                });
            }
            hideDelayRef.current = gsap.delayedCall(0.55, () => {
                if (paintedRef.current && paintedRef.current.material) {
                    paintedRef.current.material.opacity = 0;
                }
            });
        }
    };

    useFrame(() => {
        if (!groupRef.current) return;

        const scrollProgress = scrollProgressRef?.current || 0;
        const worldZ = ROOM_Z + scrollProgress + z;
        groupRef.current.visible = worldZ < MILESTONE_CORRIDOR_CLIP_Z;
        if (!groupRef.current.visible) return;

        const distanceZ = z + scrollProgress - 55;

        const revealStart = -120;
        const revealEnd = -50;
        let revealFactor = 0;

        if (distanceZ > revealStart && distanceZ < revealEnd) {
            revealFactor = (distanceZ - revealStart) / (revealEnd - revealStart);
            revealFactor = Math.min(1, Math.max(0, revealFactor));
            revealFactor = revealFactor * revealFactor;
        } else if (distanceZ >= revealEnd) {
            revealFactor = 1;
        }

        const sotyStart = -80;
        const sotyEnd = -20;
        let sotyFactor = 0;

        if (distanceZ > sotyStart && distanceZ < sotyEnd) {
            sotyFactor = (distanceZ - sotyStart) / (sotyEnd - sotyStart);
            sotyFactor = Math.min(1, Math.max(0, sotyFactor));
            sotyFactor = 1 - Math.pow(1 - sotyFactor, 2);
        } else if (distanceZ >= sotyEnd) {
            sotyFactor = 1;
        }

        const spreadX = 5;

        if (sotdRef.current) {
            sotdRef.current.position.x = -revealFactor * spreadX;
        }
        if (sotmRef.current) {
            sotmRef.current.position.x = revealFactor * spreadX;
        }

        if (sotyRef.current) {
            sotyRef.current.position.y = 0.5 + sotyFactor * 2.5;
        }
    });

    return (
        <group ref={groupRef} position={[0, 2, z]}>
            {/* Title */}
            <Text
                position={[0, 4, 0]}
                fontSize={1.2}
                color="#1a1a1a"
                anchorX="center"
                anchorY="middle"
                font="/fonts/RubikScribble-Regular.ttf"
            >
                AWARDS
            </Text>

            {/* === SOTD (behind SOTY, rendered second) === */}
            <group ref={sotdRef} position={[0, 0.5, -0.5]}>
                {/* Painted card (behind) - hidden until button hover */}
                <mesh ref={sotdCardPaintedRef} position={[0, 0, -0.001]} visible={true}>
                    <planeGeometry args={[cardHeight * cardLegacyAspect, cardHeight]} />
                    <meshBasicMaterial color="#e0e0e0"
                        map={sotdPaintedTexture}
                        transparent
                        opacity={0}
                        side={THREE.DoubleSide}
                        alphaTest={0.5}
                    />
                </mesh>
                {/* Sketch card (front) with reveal */}
                <mesh>
                    <planeGeometry args={[cardHeight * cardLegacyAspect, cardHeight]} />
                    <revealBasicMaterial
                        ref={sotdCardRevealRef}
                        map={sotdTexture}
                        transparent
                        side={THREE.DoubleSide}
                        uProgress={0.0}
                    />
                </mesh>
                {/* BUTTON */}
                <AwardButton
                    onClick={(e) => {
                        e.stopPropagation();
                        openOverlay(awardsData.sotd);
                    }}
                    texture={buttonTexture}
                    paintedTexture={buttonPaintedTexture}
                    width={buttonWidth}
                    height={buttonHeight}
                    position={[0, buttonY, 0.05]}
                    onHoverChange={makeCardHoverHandler(sotdCardRevealRef, sotdCardPaintedRef, sotdHideDelayRef)}
                />
                {/* AWARD LABEL */}
                <Text
                    position={[0, 0.95, 0.01]}
                    fontSize={0.45}
                    color="#1a1a1a"
                    anchorX="center"
                    anchorY="middle"
                    font="/fonts/CabinSketch-Bold.ttf"
                >
                    SOTD
                </Text>
                {/* AWARD COUNT */}
                <Text
                    position={[-0.05, 0, 0.01]}
                    fontSize={0.8}
                    color="#1a1a1a"
                    anchorX="center"
                    anchorY="middle"
                    font="/fonts/CabinSketch-Bold.ttf"
                >
                    {awardsData.sotd.items.length}
                </Text>
            </group>

            {/* === SOTM (behind SOTY, rendered third) === */}
            <group ref={sotmRef} position={[0, 0.5, -0.2]}>
                {/* Painted card (behind) - hidden until button hover */}
                <mesh ref={sotmCardPaintedRef} position={[0, 0, -0.001]} visible={true}>
                    <planeGeometry args={[cardHeight * cardLegacyAspect, cardHeight]} />
                    <meshBasicMaterial color="#e0e0e0"
                        map={sotmPaintedTexture}
                        transparent
                        opacity={0}
                        side={THREE.DoubleSide}
                        alphaTest={0.5}
                    />
                </mesh>
                {/* Sketch card (front) with reveal */}
                <mesh>
                    <planeGeometry args={[cardHeight * cardLegacyAspect, cardHeight]} />
                    <revealBasicMaterial
                        ref={sotmCardRevealRef}
                        map={sotmTexture}
                        transparent
                        side={THREE.DoubleSide}
                        uProgress={0.0}
                    />
                </mesh>
                {/* BUTTON */}
                <AwardButton
                    onClick={(e) => {
                        e.stopPropagation();
                        openOverlay(awardsData.sotm);
                    }}
                    texture={buttonTexture}
                    paintedTexture={buttonPaintedTexture}
                    width={buttonWidth}
                    height={buttonHeight}
                    position={[0, buttonY, 0.05]}
                    onHoverChange={makeCardHoverHandler(sotmCardRevealRef, sotmCardPaintedRef, sotmHideDelayRef)}
                />
                {/* AWARD LABEL */}
                <Text
                    position={[0, 0.95, 0.01]}
                    fontSize={0.45}
                    color="#1a1a1a"
                    anchorX="center"
                    anchorY="middle"
                    font="/fonts/CabinSketch-Bold.ttf"
                >
                    SOTM
                </Text>
                {/* AWARD COUNT */}
                <Text
                    position={[-0.05, 0, 0.01]}
                    fontSize={0.8}
                    color="#1a1a1a"
                    anchorX="center"
                    anchorY="middle"
                    font="/fonts/CabinSketch-Bold.ttf"
                >
                    {awardsData.sotm.items.length}
                </Text>
            </group>

            {/* === SOTY (front, center, rendered LAST = always on top) === */}
            <group ref={sotyRef} position={[0, 0.5, 0]}>
                {/* Painted card (behind) - hidden until button hover */}
                <mesh ref={sotyCardPaintedRef} position={[0, 0, -0.001]} visible={true}>
                    <planeGeometry args={[cardHeight * cardLegacyAspect, cardHeight]} />
                    <meshBasicMaterial color="#e0e0e0"
                        map={sotyPaintedTexture}
                        transparent
                        opacity={0}
                        side={THREE.DoubleSide}
                        alphaTest={0.5}
                    />
                </mesh>
                {/* Sketch card (front) with reveal */}
                <mesh>
                    <planeGeometry args={[cardHeight * cardLegacyAspect, cardHeight]} />
                    <revealBasicMaterial
                        ref={sotyCardRevealRef}
                        map={sotyTexture}
                        transparent
                        side={THREE.DoubleSide}
                    />
                </mesh>
                {/* BUTTON */}
                <AwardButton
                    onClick={(e) => {
                        e.stopPropagation();
                        openOverlay(awardsData.other);
                    }}
                    texture={buttonTexture}
                    paintedTexture={buttonPaintedTexture}
                    width={buttonWidth}
                    height={buttonHeight}
                    position={[0, buttonY, 0.05]}
                    onHoverChange={makeCardHoverHandler(sotyCardRevealRef, sotyCardPaintedRef, sotyHideDelayRef)}
                />
                {/* AWARD LABEL */}
                <Text
                    position={[0, 0.95, 0.01]}
                    fontSize={0.45}
                    color="#1a1a1a"
                    anchorX="center"
                    anchorY="middle"
                    font="/fonts/CabinSketch-Bold.ttf"
                >
                    OTHER
                </Text>
                {/* AWARD COUNT */}
                <Text
                    position={[-0.05, 0, 0.01]}
                    fontSize={0.8}
                    color="#1a1a1a"
                    anchorX="center"
                    anchorY="middle"
                    font="/fonts/CabinSketch-Bold.ttf"
                >
                    {awardsData.other.items.length}
                </Text>
            </group>
        </group>
    );
};

/**
 * JOURNEY Milestone - personal background
 */
const JourneyMilestone = ({ z, scrollProgressRef }) => {
    const { viewport } = useThree();
    const groupRef = useRef();
    const uoIslandRef = useRef();
    const freelanceIslandRef = useRef();

    useFrame(() => {
        if (!groupRef.current) return;

        const scrollProgress = scrollProgressRef?.current || 0;
        const worldZ = ROOM_Z + scrollProgress + z;
        groupRef.current.visible = worldZ < MILESTONE_CORRIDOR_CLIP_Z;
    });

    useFrame((state) => {
        const time = state.clock.elapsedTime;
        if (uoIslandRef.current) {
            uoIslandRef.current.position.y = 0.25 + Math.sin(time * 0.55) * 0.12;
        }
        if (freelanceIslandRef.current) {
            freelanceIslandRef.current.position.y = 0.75 + Math.sin(time * 0.45 + 1.2) * 0.14;
        }
    });

    const layoutScale = Math.min(1, viewport.width / 12);

    return (
        <group ref={groupRef} position={[0, 0, z]} scale={layoutScale}>
            <Text
                position={[0, 5.1, 0.3]}
                fontSize={1.15}
                color="#1a1a1a"
                anchorX="center"
                anchorY="middle"
                font="/fonts/RubikScribble-Regular.ttf"
            >
                JOURNEY
            </Text>
            <Text
                position={[0, 4.35, 0.3]}
                fontSize={0.28}
                color="#3f3f3f"
                anchorX="center"
                anchorY="middle"
                font="/fonts/CabinSketch-Regular.ttf"
            >
                My academic path so far...
            </Text>

            <FloatingJourneyIsland
                ref={uoIslandRef}
                position={[3.3, 0.45, 0]}
                title="B.TECH"
                date="2023–NOW"
                width={6.0}
                height={3.0}
                titleSize={1.1}
                dateSize={0.32}
            />

            <FloatingJourneyIsland
                ref={freelanceIslandRef}
                position={[-3.7, 0.65, -0.2]}
                title="INTERMEDIATE"
                date="2020–2023"
                width={7.6}
                height={2.7}
                titleSize={0.8}
                dateSize={0.28}
            />
        </group>
    );
};

const FloatingJourneyIsland = forwardRef(({ position, title, date, width, height, titleSize = width * 0.22, dateSize = width * 0.095 }, ref) => (
    <group ref={ref} position={position}>
        <mesh position={[0, -0.25, 0]} rotation={[Math.PI, 0, 0]} castShadow receiveShadow>
            <coneGeometry args={[width * 0.42, Math.max(0.9, height * 0.45), 8, 1]} />
            <meshBasicMaterial color="#b9b3a8" />
        </mesh>
        <mesh position={[0, 0.38, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[width * 0.48, width * 0.48, 0.22, 8]} />
            <meshBasicMaterial color="#c4c6b8" />
        </mesh>
        <mesh position={[0, 0.51, 0]}>
            <cylinderGeometry args={[width * 0.43, width * 0.43, 0.08, 8]} />
            <meshBasicMaterial color="#d1d0c8" />
        </mesh>

        <Text
            position={[0, 1.55, 0.12]}
            fontSize={titleSize}
            color="#d7d4ce"
            anchorX="center"
            anchorY="middle"
            font="/fonts/RubikScribble-Regular.ttf"
            outlineWidth={0.025}
            outlineColor="#77736d"
        >
            {title}
        </Text>

        <mesh position={[0, 0.14, width * 0.48]}>
            <boxGeometry args={[width * 0.7, 0.48, 0.08]} />
            <meshBasicMaterial color="#dedbd3" />
        </mesh>
        <Text
            position={[0, 0.14, width * 0.48 + 0.05]}
            fontSize={dateSize}
            color="#292621"
            anchorX="center"
            anchorY="middle"
            font="/fonts/CabinSketch-Bold.ttf"
        >
            {date}
        </Text>

        {[-1, 1].map((side) => (
            <mesh
                key={side}
                position={[side * width * 0.4, -height * 0.34, 0.08]}
                rotation={[0, 0, side * -0.35]}
            >
                <coneGeometry args={[0.16, 0.48, 5]} />
                <meshBasicMaterial color="#a19b91" />
            </mesh>
        ))}
    </group>
));

/**
 * SKILLS Milestone - Floating Balloons
 * Colorful balloons floating upward, each representing a skill
 */

// Stagger the balloons to leave room for the names after they pop.
const WIDE_LAYOUT = [[-6.4, 2.1], [-3.2, 0.1], [0, 2.65], [3.2, 0.1], [6.4, 2.1]];
const NARROW_LAYOUT = [[-3, 2.55], [0, 2.55], [3, 2.55], [-1.6, -0.65], [1.6, -0.65]];

function SkillBalloon({ skill, index, narrow, flight }) {
    const sketch = useLoader(THREE.TextureLoader, skill.sketch);
    const painted = useLoader(THREE.TextureLoader, skill.painted);
    sketch.colorSpace = painted.colorSpace = THREE.SRGBColorSpace;
    const group = useRef();
    const balloon = useRef();
    const pencil = useRef();
    const name = useRef();
    const sound = useRef();
    const hover = useRef(false);
    const popTime = useRef(null);
    const { globalVolume, isMuted } = useAudio();
    const [x, y] = (narrow ? NARROW_LAYOUT : WIDE_LAYOUT)[index];
    const phase = index * 1.73;

    const leave = () => {
        if (hover.current) document.body.style.cursor = '';
        hover.current = false;
    };
    useEffect(() => () => leave(), []);

    function over(event) {
        if (event.pointerType === 'touch' || popTime.current !== null || !flight.current.active) return;
        event.stopPropagation();
        hover.current = true;
        document.body.style.cursor = 'pointer';
    }

    function pop(event) {
        if (event.delta > 8 || popTime.current !== null || !flight.current.active) return;
        event.stopPropagation();
        leave();
        // A short colour preview replaces hover on touchscreens.
        popTime.current = event.pointerType === 'touch' ? -0.32 : -0.1;
        if (sound.current?.buffer && !isMuted) {
            if (sound.current.isPlaying) sound.current.stop();
            sound.current.setVolume(BALLOON_AUDIO_SETTINGS.volume * globalVolume);
            sound.current.play();
        }
    }

    useFrame(({ clock }, delta) => {
        const { active, reveal, spread } = flight.current;
        if (!active) {
            leave();
            popTime.current = null;
            return;
        }
        const time = clock.elapsedTime;
        const age = popTime.current;
        const returning = age !== null && age >= 3.1;
        const burst = age === null || returning ? 0 : THREE.MathUtils.smoothstep(age, 0, 0.27);
        const rise = returning ? 1 - (1 - Math.min(1, (age - 3.1) / 1.5)) ** 3 : 1;
        const target = hover.current || (age !== null && !returning) ? 1 : 0;
        pencil.current.uProgress = THREE.MathUtils.damp(pencil.current.uProgress, target, 12, delta);
        if (returning) pencil.current.uProgress = 0;

        const sway = Math.sin(time * 0.54 + phase);
        const direction = x === 0 ? -1 : Math.sign(x);
        group.current.position.set(
            x + sway * 0.13 + direction * spread * (Math.abs(x) + 5),
            y + Math.sin(time * 0.82 + phase) * 0.21 - (1 - reveal) * 8 - (1 - rise) * 12,
            Math.cos(phase) * 0.32
        );
        group.current.scale.setScalar(reveal * (narrow ? 0.94 : 1));
        balloon.current.rotation.z = sway * 0.085;
        balloon.current.visible = burst < 1;
        balloon.current.scale.setScalar((1 + pencil.current.uProgress * 0.1 + burst * 0.32) *
            (1 - THREE.MathUtils.smoothstep(burst, 0.65, 1)));

        if (name.current) {
            const opacity = age === null ? 0 : THREE.MathUtils.smoothstep(age, 0.22, 0.43) * (1 - THREE.MathUtils.smoothstep(age, 1.95, 3.1));
            name.current.visible = opacity > 0;
            name.current.fillOpacity = name.current.outlineOpacity = opacity;
            name.current.scale.setScalar((narrow ? 0.81 : 1) * (0.55 + burst * 0.45));
        }
        if (age !== null) popTime.current = age >= 4.6 ? null : age + delta;
    });

    return (
        <group ref={group}>
            <group ref={balloon}>
                <mesh renderOrder={2}>
                    <planeGeometry args={[3.1, 4.39]} />
                    <meshBasicMaterial map={painted} transparent depthWrite={false} fog={false} toneMapped={false} />
                </mesh>
                <mesh position-z={0.01} renderOrder={3} onClick={pop} onPointerOver={over} onPointerOut={leave}>
                    <planeGeometry args={[3.1, 4.39]} />
                    <revealBasicMaterial ref={pencil} map={sketch} transparent depthWrite={false} toneMapped={false} />
                </mesh>
            </group>
            <Text ref={name} position={[0, 0.5, 0.15]} font="/fonts/CabinSketch-Bold.ttf"
                fontSize={skill.label.length > 6 ? 0.74 : 0.96} color="#fffdf8"
                outlineWidth={0.038} outlineColor="#282623" fillOpacity={0} outlineOpacity={0}
                anchorX="center" anchorY="middle" renderOrder={4} material-fog={false}>
                {skill.label}
            </Text>
            <PositionalAudio ref={sound} url="/sounds/baloonpoop.mp3" distanceModel="exponential"
                rolloffFactor={BALLOON_AUDIO_SETTINGS.rolloff} refDistance={BALLOON_AUDIO_SETTINGS.distance} loop={false} />
        </group>
    );
}

function SkillsMilestone({ z, scrollProgressRef }) {
    const groupRef = useRef();
    const narrow = useThree(state => state.size.width < state.size.height);
    const flight = useRef({ active: false, reveal: 0, spread: 0 });

    useFrame(({ camera }) => {
        const relativeZ = z + scrollProgressRef.current;
        const active = relativeZ > -48 && ROOM_Z + relativeZ < MILESTONE_CORRIDOR_CLIP_Z;
        groupRef.current.visible = flight.current.active = active;
        if (!active) return;
        // Fit the labels inside the view while approaching, then let the balloons pass the camera.
        groupRef.current.getWorldPosition(_tempVec3).applyMatrix4(camera.matrixWorldInverse);
        const depth = Math.max(0.1, -_tempVec3.z);
        const viewHeight = 2 * depth / camera.projectionMatrix.elements[5];
        const viewWidth = 2 * depth / camera.projectionMatrix.elements[0];
        const fit = Math.min(1.3, viewWidth / (narrow ? 11.5 : 19), viewHeight / 19);
        groupRef.current.scale.setScalar(Math.max(0.12, fit));

        flight.current.reveal = THREE.MathUtils.smoothstep(relativeZ, -48, -17);
        flight.current.spread = THREE.MathUtils.smoothstep(relativeZ, -4, 15);
    });

    return (
        <group ref={groupRef} position={[0, 0, z]}>
            <Text position={[0, 6.25, 0.5]} fontSize={1.2} color="#1a1a1a"
                font="/fonts/RubikScribble-Regular.ttf">SKILLS</Text>
            <Text position={[0, 5.35, 0.5]} fontSize={0.36} color="#464646"
                font="/fonts/CabinSketch-Regular.ttf">Technologies I love working with</Text>
            {ABOUT_SKILLS.map((skill, index) => (
                <SkillBalloon key={skill.label} skill={skill} index={index} narrow={narrow} flight={flight} />
            ))}
        </group>
    );
}

export default InfiniteSkyManager;
