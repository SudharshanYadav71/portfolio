import { useLayoutEffect, useRef, useState } from 'react';
import { GALLERY_PROJECTS } from '../../config/galleryProjects';
import { useScene } from '../../context/SceneContext';
import { useAchievements } from '../../context/AchievementsContext';
import { useAudio } from '../../context/AudioManager';
import useGalleryRope from '../../hooks/useGalleryRope';
import '../../styles/GalleryLine.scss';

export default function GalleryLine() {
    const { currentRoom, isTeleporting, exitRequested } = useScene();
    return currentRoom === 'gallery' && !isTeleporting && !exitRequested ? <Clothesline /> : null;
}

function Clothesline() {
    const strip = useRef(null);
    const touch = useRef(false);
    const [preview, setPreview] = useState(null);
    const [selected, setSelected] = useState(null);
    const { unlockAchievement, hidePopup } = useAchievements();
    const { play } = useAudio();

    const cord = useRef(null);
    const motion = useGalleryRope(strip, cord, Boolean(selected));

    function inspect(project) {
        if (touch.current && preview !== project.id) {
            setPreview(project.id);
            return;
        }
        hidePopup();
        unlockAchievement('gallery_inspect');
        play('papersound', { volume: 0.6 });
        setSelected(project);
        setPreview(null);
    }

    return (
        <section className="gallery-line" aria-label="Projects">
            <svg ref={cord} className="gallery-cord" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
                <path d="M0 0 Q500 200 1000 0" vectorEffect="non-scaling-stroke" />
                <path d="M0 2 Q500 198 1000 2" opacity=".35" vectorEffect="non-scaling-stroke" />
            </svg>
            <div className="gallery-strip" ref={strip} onPointerDown={e => {
                touch.current = e.pointerType === 'touch';
                if (e.target === e.currentTarget) setPreview(null);
            }}>
                {[...GALLERY_PROJECTS, ...GALLERY_PROJECTS].map((project, i) => (
                    <button key={i} tabIndex={i < GALLERY_PROJECTS.length ? 0 : -1}
                        aria-hidden={i >= GALLERY_PROJECTS.length || undefined} className="gallery-print" type="button"
                        style={{ '--tilt': [-1, 1, -1.6, 1.5, -1, 1][i % GALLERY_PROJECTS.length] + 'deg',
                            '--phase': -(i % GALLERY_PROJECTS.length) * .85 + 's' }}
                        aria-haspopup="dialog" aria-label={project.title}
                        data-preview={preview === project.id}
                        onClick={e => {
                            if (e.detail && motion.current.dragged) return;
                            if (e.detail === 0) touch.current = false;
                            inspect(project);
                        }}>
                        <span className="gallery-paper">
                            <span className="gallery-label">{project.title}</span>
                            <span className="gallery-art">
                                <img src={project.front} alt="" draggable="false" />
                                <img src={project.painted} alt="" draggable="false" />
                            </span>
                        </span>
                        {preview === project.id && <span className="gallery-tap">Tap for details</span>}
                    </button>
                ))}
            </div>
            <span className="gallery-hint" aria-hidden="true">&larr; <span>Swipe</span> to explore &rarr;</span>
            {selected && <Details project={selected} dismiss={() => setSelected(null)} />}
        </section>
    );
}

const logos = { React: 'react', 'Tailwind CSS': 'tailwind', Firebase: 'firebase' };

function Details({ project, dismiss }) {
    const ref = useRef(null);
    useLayoutEffect(() => {
        const dialog = ref.current;
        dialog.showModal();
        return () => dialog.close();
    }, []);
    return (
        <dialog className="gallery-details" ref={ref} aria-labelledby="gallery-title"
            onCancel={dismiss} onKeyDown={e => e.stopPropagation()}
            onClick={e => { if (e.target === e.currentTarget) dismiss(); }}>
            <article>
                <button type="button" className="gallery-close" aria-label="Close project details" onClick={dismiss}>×</button>
                <div className="gallery-description">
                    <h2 id="gallery-title">{project.title}</h2>
                    <h3>Project details</h3>
                    <p>{project.description}</p>
                </div>
                <div className="gallery-tech">
                    <h3>Tech stack</h3>
                    {project.techStack.length ? (
                        <ul>
                            {project.techStack.map(name => (
                                <li key={name}>
                                    {logos[name] && <img src={'/textures/gallery/' + logos[name] + 'logo_painted.webp'} alt="" />}
                                    {name}
                                </li>
                            ))}
                        </ul>
                    ) : <p>Stack not listed</p>}
                </div>
                <a href={project.url} target="_blank" rel="noopener noreferrer">Open project ↗</a>
            </article>
        </dialog>
    );
}
