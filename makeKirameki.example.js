import { makeKirameki } from "./makeKirameki.js";
import { OpenEXR } from "https://code4fukui.github.io/OpenEXR/OpenEXR.js";

const img = makeKirameki(500, 500);
const bin = OpenEXR.encode(img);
await Deno.writeFile("kirameki.exr", bin);

