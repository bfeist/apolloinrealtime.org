import type { MocrMissionId } from "./urls.js";

/** Console coordinates follow public/{11,13}/MOCRviz/MOCRviz.js. The image
 * starts 68px below that coordinate origin and measures 746 by 419px. */
export const CONSOLES: readonly (readonly [number, number, number, string, boolean?])[] = [
  [47, 35, 245, "B"],
  [48, 50, 290, "C", true],
  [49, 80, 275, "R", true],
  [19, 127, 195, "R"],
  [20, 218, 151, "FI"],
  [21, 307, 102, "G"],
  [12, 196, 280, "S"],
  [13, 240, 305, "R", true],
  [14, 279, 231, "C"],
  [15, 320, 260, "R", true],
  [17, 366, 166, "E"],
  [18, 416, 136, "GNC"],
  [58, 469, 105, "T"],
  [57, 528, 71, "LM"],
  [16, 217, 366, "E"],
  [5, 286, 323, "P"],
  [6, 344, 291, "A"],
  [50, 454, 214, "FD"],
  [7, 470, 260, "L", true],
  [8, 500, 240, "R", true],
  [9, 538, 161, "FA"],
  [11, 581, 130, "N"],
  [42, 600, 170, "T", true],
  [43, 623, 152, "C", true],
  [2, 550, 247, "FO"],
  [3, 645, 182, "M"],
  [53, 686, 155, "I"],
];

// Position keys refer to the common drawing. Apollo 15 has one surgeon
// headset (CH12 is comm support) and INCO at position 3006. ALSEP network
// control is a separate support loop.
const assignments: Record<MocrMissionId, Record<number, [number, string] | null>> = {
  "11": {
    16: [16, "I"],
    17: [17, "E"],
    18: [18, "G"],
    5: [5, "O"],
    57: [57, "C"],
    53: [8, "FR"],
  },
  "13": { 16: [16, "CE"], 17: [17, "PE"], 18: [18, "CG"], 57: [57, "LG"] },
  "15": {
    12: [13, "S"],
    13: null,
    16: [53, "I"],
    17: [17, "E"],
    18: [18, "G"],
    48: [48, "E"],
    53: null,
    57: [57, "C"],
  },
};

export function consolesFor(mission: MocrMissionId) {
  return CONSOLES.flatMap(([position, x, y, label, small]) => {
    const assignment = assignments[mission][position];
    if (assignment === null) return [];
    const [id, text] = assignment ?? [position, label];
    return [{ position, id, x, y, label: text, small }];
  });
}
