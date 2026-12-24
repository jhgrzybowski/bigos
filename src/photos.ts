export type Pt = readonly [number, number]

export interface Photo {
  file: string
  year: number
  w: number
  h: number
  /** Point that stays put on screen at rest, and the eye distance that sets the scale. */
  anchor: Pt
  span: number
  /** The same spots of the kitchen marked in every photo, in photo pixels. null = not visible. */
  marks: (Pt | null)[]
}

// Order of marks: left eye, right eye, lamp left, lamp right, shelf corner,
// tile joint, table corner, worktop corner, stripe end, clock, bowl.
export const PHOTOS: Photo[] = [
  { file: '2020', year: 2020, w: 1200, h: 1600, anchor: [746, 411], span: 80,
    marks: [[707, 415], [785, 408], [347, 217], [638, 240], [1130, 275], [402, 378], [597, 845], [1037, 590], [1118, 473], [1042, 217], [620, 930]] },
  { file: '2021', year: 2021, w: 1200, h: 1600, anchor: [706, 580], span: 73,
    marks: [[672, 577], [741, 583], [292, 415], [592, 440], [992, 478], [332, 553], [510, 1000], [935, 740], [994, 636], [915, 432], [548, 1110]] },
  { file: '2022', year: 2022, w: 1200, h: 1600, anchor: [764, 322], span: 95,
    marks: [[718, 325], [810, 320], [290, 105], [675, 155], null, [353, 312], [525, 912], [1155, 640], null, [1140, 160], [605, 1055]] },
  { file: '2023', year: 2023, w: 1205, h: 1600, anchor: [604, 368], span: 86,
    marks: [[562, 376], [645, 361], [197, 187], [510, 225], [1088, 270], [270, 372], [462, 940], [1040, 630], [1118, 488], [1000, 210], [430, 1103]] },
  { file: '2024', year: 2024, w: 1205, h: 1600, anchor: [690, 434], span: 92,
    marks: [[643, 434], [737, 434], [283, 347], [563, 362], [1057, 380], [347, 505], [470, 985], [965, 700], [1045, 586], [975, 327], [540, 1170]] },
  { file: '2025', year: 2025, w: 1205, h: 1600, anchor: [548, 463], span: 95,
    marks: [[499, 468], [596, 458], [238, 350], null, [972, 378], [303, 493], [468, 955], [900, 690], [965, 566], [895, 331], [538, 1085]] },
  { file: '2026', year: 2026, w: 1205, h: 1600, anchor: [588, 458], span: 88,
    marks: [[545, 461], [632, 455], [198, 388], [475, 397], [912, 397], [275, 533], [462, 980], [890, 690], [912, 575], [835, 348], [508, 1190]] },
  { file: '2026-razem', year: 2026, w: 1205, h: 1600, anchor: [672, 458], span: 90,
    marks: [[518, 462], [590, 456], [162, 370], [438, 393], null, [243, 522], [420, 975], null, null, null, null] },
]
