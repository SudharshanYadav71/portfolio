// The same artwork is used for each pencil sketch and its painted reveal.
const skills = [
    {
        label: 'SQL', color: '#54b9f0', ink: '#154b81',
        icon: '<path d="M-80-56v109c0 46 160 46 160 0V-56M-80-4c0 46 160 46 160 0"/><ellipse cy="-56" rx="80" ry="32"/>'
    },
    {
        label: 'SPARK', color: '#ff9d58', ink: '#953606',
        icon: '<path d="M-97-32l78 4 50-77 7 82 70 24-75 29-17 69-37-61-78 19 58-53z"/>'
    },
    {
        label: 'POWER BI', color: '#ffcf38', ink: '#714809',
        icon: '<rect x="-83" y="2" width="39" height="86" rx="7"/><rect x="-20" y="-44" width="39" height="132" rx="7"/><rect x="43" y="-92" width="39" height="180" rx="7"/>'
    },
    {
        label: 'PYTHON', color: '#89aafa', ink: '#234982',
        icon: '<g id="upper"><path d="M-55-52v-21Q-55-99 0-99T55-73v43Q55-6 32-6H-28Q-60-6-60 26v20h-10q-28 0-28-46t28-46h70"/><circle cx="-28" cy="-74" r="4"/></g><use href="#upper" transform="rotate(180)"/>'
    },
    {
        label: 'MS FABRIC', color: '#4ed4b2', ink: '#015958',
        icon: '<path d="M-98 68l30-121q6-25 37-25h135L89-27H-19q-17 0-21 18l-22 87q-8 27-36-10zM-39-10H69L56 31H-48M-48 47H30L18 88h-86"/>'
    }
];

function balloon({ label, color, ink, icon }, painted) {
    const line = painted ? ink : '#484644';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="850" viewBox="0 0 600 850">
      <defs>
        <radialGradient id="wash" cx="37%" cy="24%" r="76%">
          <stop stop-color="#fffefa"/><stop offset=".54" stop-color="${painted ? color : '#f4f3f0'}"/>
          <stop offset="1" stop-color="${painted ? ink : '#d6d4d1'}"/>
        </radialGradient>
      </defs>
      <g stroke="${line}" stroke-linejoin="round" stroke-linecap="round" fill="none">
        <path stroke-width="5" d="M302 611c-2 64-128 73-85 110 49 40 166-89 171-35 6 47-139 87-91 117 17 10 66-16 75-27"/>
        <path fill="url(#wash)" stroke-width="7" d="M302 602C190 578 34 395 37 260 39 102 151 20 300 19 451 17 565 114 562 266 560 406 409 579 302 602Z"/>
        <path opacity=".58" stroke-width="3" d="M256 577C81 422 20 278 78 155Q138 24 306 28M353 33Q550 68 554 254C553 394 432 520 368 554"/>
        <path fill="${painted ? color : '#eee'}" stroke-width="6" d="M301 594l-19 33q18 9 40-1z"/>
        <path stroke="white" stroke-width="19" opacity=".8" d="M105 185q17-51 77-84"/>
        <g transform="translate(300 219)" stroke-width="16">${icon}</g>
      </g>
      <text x="300" y="410" text-anchor="middle" font-family="Arial, sans-serif" font-weight="900" font-size="${label.length > 6 ? 68 : 85}" fill="${painted ? '#161c22' : '#262522'}" stroke="#fff" stroke-width="6" paint-order="stroke" textLength="${Math.min(375, label.length * 65)}" lengthAdjust="spacingAndGlyphs">${label}</text>
    </svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

export const ABOUT_SKILLS = skills.map(skill => ({
    label: skill.label,
    sketch: balloon(skill, false),
    painted: balloon(skill, true),
}));
