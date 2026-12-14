// Locker swatches and model palettes use the same index in every category.
export const kit = {
  outfit: [
    ['Ember', 'Alpine orange', '#ff6224'],
    ['Glacier', 'Arctic cyan', '#09cde4'],
    ['Twilight', 'Violet and fuchsia', '#945eff'],
    ['Polar', 'Snow white and cobalt', '#eff7ff'],
    ['Spruce', 'Pine green and sage', '#19866e'],
    ['Solar', 'Race yellow and carbon', '#ffcf1b'],
    ['Signal', 'Cherry red and navy', '#ec2848'],
  ],
  pants: [
    ['Matched', 'Jacket colorway', '#324259'],
    ['Graphite', 'Black ripstop', '#161c2b'],
    ['Sandstone', 'Warm beige', '#dbb487'],
    ['Cobalt', 'Electric blue', '#2867e9'],
    ['Lichen', 'Alpine olive', '#83975a'],
    ['Frost', 'Soft white', '#ebf2f8'],
  ],
  headwear: [
    ['Carbon', 'Matte black helmet', '#202c42'],
    ['Chalk', 'Ice white helmet', '#f4faff'],
    ['Volt', 'Lime racing helmet', '#cbf420'],
    ['Fjord', 'Teal cuffed beanie', '#1cb8a7'],
    ['Berry', 'Pom beanie', '#ea365d'],
  ],
  lens: [
    ['Amber', 'Sunrise mirror', '#ffb20e'],
    ['Ice', 'Blue mirror', '#28c9ff'],
    ['Prism', 'Rose mirror', '#ff4bbd'],
    ['Flash', 'Green mirror', '#79f270'],
    ['Smoke', 'Silver mirror', '#a9b6cb'],
  ],
  pack: [
    ['None', 'No bag', '#35415a'],
    ['Crossbody', 'Utility sling', '#364960'],
    ['Traverse', 'Blue daypack', '#1978da'],
    ['Summit', 'Orange daypack', '#f66626'],
  ],
}

export const extraCoats = [
  {
    base: 0xeff7ff,
    light: 0x85ddff,
    shadow: 0x94b5dc,
    panel: 0x1f54c0,
    pants: 0x214e91,
    band: 0x1f54c0,
  },
  {
    base: 0x19866e,
    light: 0x99d5aa,
    shadow: 0x0c544f,
    panel: 0x103f43,
    pants: 0x223e37,
    band: 0x99d5aa,
  },
  {
    base: 0xffcf1b,
    light: 0xffec68,
    shadow: 0xe6870b,
    panel: 0x161c26,
    pants: 0x181e29,
    band: 0x161c26,
  },
  {
    base: 0xec2848,
    light: 0xff7565,
    shadow: 0xad163d,
    panel: 0x192543,
    pants: 0x17223d,
    band: 0xedf7ff,
  },
]

// Main fabric, abrasion guards and raised pocket flaps.
export const trouserColors = [
  null,
  [0x161c2b, 0x0f1421, 0x2e3850],
  [0xdbb487, 0x896148, 0xa9764d],
  [0x2867e9, 0x153374, 0x2050ac],
  [0x83975a, 0x404e31, 0x5f744a],
  [0xebf2f8, 0x8fa3ba, 0xb5c7dc],
]

export const helmets = [
  [0x202c42, 0x101629, 0x324259],
  [0xf4faff, 0x91a5ba, 0xd6ebff],
  [0xcbf420, 0x2a3849, 0xe5ff68],
]

// Reflected sky, horizon and two layered ridgelines for each curved lens.
export const mirrors = [
  ['#642354', '#ff5822', '#ffc411', '#fff78a', '#ff6b29', '#e95821', '#672049'],
  ['#18277a', '#0070ed', '#23cffa', '#bcffff', '#059bd1', '#117aea', '#132976'],
  ['#3b157b', '#923ad9', '#ff4bbd', '#ffcefd', '#fc6167', '#be41ab', '#581760'],
  ['#05506a', '#0cc9ae', '#82f358', '#f7ffd0', '#dbea45', '#20bc79', '#0c474a'],
  ['#20273e', '#516182', '#a9c1dc', '#f6feff', '#8b99b8', '#7085a6', '#1d273e'],
]
