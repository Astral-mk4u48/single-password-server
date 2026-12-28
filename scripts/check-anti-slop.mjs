import fs from "fs";
import path from "path";

const ROOTS = ["src", "DESIGN.md", "README.md"];
const BANNED_CLASS_RE = /(indigo|violet|purple)-[0-9]{2,3}|bg-clip-text|backdrop-blur|blur-3xl|tracking-widest/;
const BANNED_DASH_RE = /[\u2013\u2014]/;
const BANNED_BUZZWORDS_RE = /\b(supercharge|seamless|unlock|empower|revolutionize|all-in-one|effortlessly|game-changer|next-gen)\b/i;

function walk(targetPath) {
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) return [targetPath];
  const entries = fs.readdirSync(targetPath, { withFileTypes: true });
  return entries.flatMap((entry) => walk(path.join(targetPath, entry.name)));
}

const failures = [];

for (const root of ROOTS) {
  if (!fs.existsSync(root)) continue;
  for (const file of walk(root)) {
    const content = fs.readFileSync(file, "utf8");
    const lines = content.split("\n");
    lines.forEach((line, idx) => {
      if (file.startsWith("src") && BANNED_CLASS_RE.test(line)) {
        failures.push(`${file}:${idx + 1} banned Tailwind class match`);
      }
      if (BANNED_DASH_RE.test(line)) {
        failures.push(`${file}:${idx + 1} em/en dash found`);
      }
      if (BANNED_BUZZWORDS_RE.test(line)) {
        failures.push(`${file}:${idx + 1} banned buzzword found: ${line.trim()}`);
      }
    });
  }
}

if (failures.length > 0) {
  console.error("Anti-slop audit failed:\n" + failures.join("\n"));
  process.exit(1);
}

console.log("Anti-slop audit passed across src/, DESIGN.md, and README.md.");
