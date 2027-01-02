// The five film emblems stay on the inner seal, independent of the eight playable slots.
const glyphs = [
  'M-10 -3L-3 -1Q-2 -8 4 -6L10 -3L5 -2L3 3L-7 7L-4 2Z',
  'M-9 -8Q-10 -1 -4 -3L0 -5L4 -3Q10 -1 9 -8Q13 0 5 2L3 8H-3L-5 2Q-13 0 -9 -8',
  'M0 -9Q10 -8 7 -1L2 4Q-1 7 7 6Q-4 12 -4 5L-6 -1Q-10 -8 0 -9M-4 -4L-1 -2L-2 -5ZM4 -4L1 -2L2 -5Z',
  'M0 -10Q8 -5 3 0L8 -3Q10 7 0 9Q-11 5 -6 -5L-3 -1Z',
  'M-3 -4L-8 -9L-6 -3L-10 -4L-5 0L-10 4L-5 3L-7 9L-2 5L0 8L2 5L7 9L5 3L10 4L5 0L10 -4L6 -3L8 -9L3 -4L0 -7Z',
];

export function yantraDial(): string {
  return `<svg class="yantra-dial" viewBox="-200 -200 400 400" aria-hidden="true">
    <defs>
      <linearGradient id="yantra-metal" x1="0" y1="0" x2="0.38" y2="1">
        <stop stop-color="#fff5ab"/><stop offset=".4" stop-color="#ffbf34"/>
        <stop offset=".66" stop-color="#be5b0b"/><stop offset="1" stop-color="#ffe188"/>
      </linearGradient>
    </defs>
    <circle r="179" fill="none" stroke="#efb845" stroke-width="1"/>
    <circle r="171" fill="none" stroke="#e39033" stroke-width="5" stroke-dasharray="1 5.715"/>
    <circle r="145" fill="none" stroke="#c36a1f" stroke-width="2"/>
    <path d="M0 114L-108.42 35.23L-67.01 -92.23H67.01L108.42 35.23Z"
      fill="#721b0c" stroke="url(#yantra-metal)" stroke-width="5"/>
    ${glyphs.map((d,i) => `<g transform="rotate(${72*i})">
      <path d="M-65 -90H65L0 0Z" fill="url(#yantra-metal)" stroke="#964110" stroke-width="2"/>
      <path d="${d}" transform="translate(0 -78) rotate(${-72*i}) scale(.8)" fill-rule="evenodd" fill="#361723"/>
    </g>`).join('')}
    <circle r="65" fill="#942f11" stroke="#ffe283" stroke-width="4"/>
    <g class="yantra-pointer"><path d="M-12 -93L0 -111L12 -93L0 -98Z" fill="#fff9b5" stroke="#f48910" stroke-width="2"/></g>
  </svg>`;
}
