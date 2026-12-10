export interface Kit {
  shirt: string;
  trim: string;
  ink: string;
}

export const KITS: Kit[] = [
  { shirt: "#f2d15a", trim: "#123d22", ink: "#1a1406" },
  { shirt: "#f7f4ea", trim: "#1d4e89", ink: "#142033" },
  { shirt: "#e23b3b", trim: "#1a1a1a", ink: "#fff8f2" },
  { shirt: "#8fd3ef", trim: "#0c2340", ink: "#0c2340" },
  { shirt: "#f27d16", trim: "#1b1b1b", ink: "#1b1208" },
  { shirt: "#6d4bb8", trim: "#f4ecff", ink: "#fffaf5" },
  { shirt: "#1f8a4c", trim: "#f4f1e8", ink: "#f4f1e8" },
  { shirt: "#7a1f2b", trim: "#f2d7a1", ink: "#fff6e8" },
];

export function kitFor(index: number): Kit {
  return KITS[index % KITS.length];
}
