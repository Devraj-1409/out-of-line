/**
 * Line drawings, each 100 units wide with its foot at 0 0 and up being negative. Classes: p is paper with an ink
 * outline, i is solid ink, l is only a line, a and b are the two countries' inks.
 */
const p = (d: string, cls = 'p') => `<path class="${cls}" d="${d}"/>`;
const box = (x: number, y: number, w: number, h: number, cls = 'p', more = '') => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" ${more}/>`;
const dot = (x: number, y: number, r: number, cls = 'i') => `<circle class="${cls}" cx="${x}" cy="${y}" r="${r}"/>`;

const stars = Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI) / 6;
  return dot(43 * Math.sin(a), -50 - 43 * Math.cos(a), 1.7);
}).join('');

export const DRAWINGS: Record<string, { height: number; art: string }> = {
  pitch: {
    height: 65,
    art:
      box(-50, -64.8, 100, 64.8) +
      p('M0 0V-64.8', 'l') +
      dot(0, -32.4, 8.7, 'l') +
      dot(0, -32.4, 1) +
      box(-50, -51.6, 15.7, 38.4, 'l') +
      box(34.3, -51.6, 15.7, 38.4, 'l') +
      box(-50, -41, 5.2, 17.4, 'l') +
      box(44.8, -41, 5.2, 17.4, 'l'),
  },
  hut: {
    height: 64,
    art:
      box(18, -62, 8, 18) +
      p('M-40 0V-32L0 -54L40 -32V0Z') +
      p('M-40 -17H40', 'l') +
      p('M-50 -27L0 -56L50 -27L47 -22L0 -49L-47 -22Z', 'i') +
      box(-7, -15, 14, 15, 'i') +
      box(-31, -13, 13, 9) + p('M-24.5 -13V-4', 'l') +
      box(18, -13, 13, 9) + p('M24.5 -13V-4', 'l') +
      box(-15, -37, 9, 9) + box(6, -37, 9, 9) +
      p('M-32 -17V-22M-24 -17V-22M-16 -17V-22M-8 -17V-22M0 -17V-22M8 -17V-22M16 -17V-22M24 -17V-22M32 -17V-22', 'l'),
  },
  cow: {
    height: 70,
    art:
      // The two legs on the far side, then the body, then the near legs.
      p('M-10 -24L-9 0H-3L-3 -24ZM27 -24L28 0H34L35 -26Z') +
      p('M43 -49C50 -46 47 -32 49 -20', 'l') + p('M47 -22C45 -15 47 -11 50 -9C52 -13 52 -18 51 -22Z', 'i') +
      p('M-29 -55C-18 -51 18 -52 38 -53C45 -52 46 -46 45 -38C45 -31 44 -28 42 -24C30 -17 -6 -17 -18 -20C-27 -24 -31 -33 -33 -40Z') +
      p('M2 -52C-2 -43 5 -36 13 -38C21 -40 23 -47 21 -52.5Z', 'i') + p('M44 -43C36 -44 32 -37 36 -31C38 -28 42 -28 44 -31Z', 'i') + p('M-18 -34C-13 -38 -7 -33 -9 -28C-12 -24 -20 -27 -18 -34Z', 'i') +
      p('M20 -20C20 -14 30 -14 31 -21') +
      p('M-22 -23L-20 0H-13L-12 -21ZM33 -24L36 0H43L44 -28') +
      p('M-20 -3.5H-13V0H-20ZM36 -3.5H43V0H36Z', 'i') +
      p('M-31 -59C-36 -61 -41 -60 -43 -57L-50 -42C-51 -37 -46 -34 -41 -36L-31 -43Z') +
      p('M-50 -42C-51 -37 -46 -34 -41 -36C-42 -41 -46 -43 -50 -42Z', 'i') +
      p('M-38 -60C-41 -64 -40 -67 -37 -68M-33 -59.5C-33 -64 -31 -66 -28 -66', 'l') +
      p('M-31 -57C-26 -60 -22 -58 -21 -55C-24 -52 -29 -52 -31 -54Z') +
      dot(-39.5, -51, 1.2) +
      p('M-30 -40L-24 -33', 'l') + p('M-29 -34H-22L-20.5 -26H-30.5Z') + dot(-25.5, -25, 1.3),
  },
  boot: {
    height: 84,
    art:
      p('M-42 -82C-32 -85 -16 -84 -8 -81L-5 -52C2 -42 18 -38 32 -34C45 -30 50 -22 49 -11H-47C-49 -26 -41 -40 -42 -58Z') +
      p('M-48 -11H50C51 -6 50 -3 48 0H38L36 -4H31L29 0H20L18 -4H13L11 0H2L0 -4H-5L-7 0H-14V-4H-20V0H-46C-49 -3 -49 -7 -48 -11Z', 'i') +
      p('M32 -34C26 -28 25 -19 28 -11', 'l') +
      p('M-46 -27C-36 -30 -28 -26 -26 -11', 'l') +
      p('M-42 -72C-32 -74 -17 -74 -7 -71', 'l') +
      p('M-20 -66L-6 -63M-20 -57L-5 -54M-17 -48L-1 -48M-10 -40L7 -42M-1 -33L15 -38', 'l') +
      [[-20, -66], [-20, -57], [-17, -48], [-10, -40], [-1, -33]].map(([x, y]) => dot(x, y, 1.6)).join('') +
      p('M-42 -80C-49 -82 -50 -73 -42 -72', 'l'),
  },
  coin: {
    height: 100,
    art: dot(0, -50, 50, 'p') + dot(0, -50, 36, 'l') + stars + `<text x="-14" y="-33" style="font-size:46px;font-weight:800">2</text><text x="16" y="-46" style="font-size:9.5px;font-weight:800">EURO</text>`,
  },
  ant: {
    height: 62,
    art:
      p('M-12 -34L-22 -52L-32 -58M-6 -34L-4 -54L-10 -62M0 -34L12 -51L22 -56M-12 -28L-22 -10L-32 -4M-6 -28L-4 -8L-10 0M0 -28L12 -11L22 -6', 'l') +
      p('M-34 -35L-42 -45L-50 -44M-34 -27L-42 -17L-50 -18', 'l') +
      `<ellipse class="i" cx="29" cy="-31" rx="20" ry="13"/><ellipse class="i" cx="-7" cy="-31" rx="13" ry="7"/><ellipse class="i" cx="-29" cy="-31" rx="10.5" ry="9"/><circle class="i" cx="7.5" cy="-31" r="3"/>` +
      dot(-34, -35.5, 1.4, 'p') + dot(-34, -26.5, 1.4, 'p'),
  },
  salt: {
    height: 104,
    art: p('M-48 -76L-4 -58L-4 0L-48 -20ZM-4 -58L48 -80L48 -24L-4 0ZM-48 -76L4 -98L48 -80L-4 -58Z') + p('M-38 -58L-26 -53M-38 -48L-31 -45M14 -30L30 -37', 'l'),
  },
};

/** The top of the summit seen from above, in centimetres from the crossing: bare rock with the number cut into it. */
export const ROCK =
  '<path class="p" style="fill-opacity:0.72" d="M-52 -12L-40 -34L-14 -46L12 -41L34 -47L50 -26L46 -4L56 14L42 36L20 40L4 50L-22 44L-34 47L-50 28L-44 8Z"/>' +
  '<path class="l" style="stroke-width:1.5px" d="M-40 -34L-34 -25L-39 -14M-14 -46L-12 -38L-20 -34M34 -47L31 -38L38 -31M56 14L45 15L41 23M-50 28L-39 27L-35 34"/>';
export const NUMBER = '<text x="11" y="31" style="font-size:15px;font-weight:800;letter-spacing:0.04em">110</text>';

const stamp = (x: number, ink: 'a' | 'b') => {
  // A mountain in a frame with a perforated edge.
  const holes = [0, 1, 2, 3].map((i) => `M${x + 2.6 + i * 4.3} -47v.01M${x + 2.6 + i * 4.3} -25v.01`).join('') + [0, 1, 2, 3].map((i) => `M${x} ${-43.4 + i * 5}v.01M${x + 18} ${-43.4 + i * 5}v.01`).join('');
  return `${box(x, -47, 18, 22)}<rect class="${ink}" x="${x + 2.2}" y="-44.8" width="13.6" height="17.6"/>${p(`M${x + 2.2} -27.2L${x + 7} -36L${x + 9.2} -32.5L${x + 11.4} -38L${x + 15.8} -27.2Z`)}<path class="l" style="stroke-width:3px" d="${holes}"/>`;
};
const address = (x: number, code: string, country: string) =>
  p(`M${x - 28} -8q3 -5 6 0t6 0t6 0t6 0t6 0t6 0t6 0`, 'l') +
  `<text x="${x}" y="9" style="font-size:9.4px;font-weight:700">${code} Jungholz</text><text x="${x}" y="21" style="font-size:9.4px;font-weight:700">${country}</text>`;
/** An envelope, in millimetres from its middle. */
export const LETTER =
  '<rect class="p" x="-110" y="-55" width="220" height="110" rx="2"/>' +
  stamp(-102, 'a') + stamp(84, 'b') +
  p('M-80 -42q5 -3 10 0t10 0M-80 -36q5 -3 10 0t10 0M-80 -30q5 -3 10 0t10 0M80 -42q-5 -3 -10 0t-10 0M80 -36q-5 -3 -10 0t-10 0M80 -30q-5 -3 -10 0t-10 0', 'l') +
  address(-62, '87491', 'Germany') + address(60, '6691', 'Austria');
