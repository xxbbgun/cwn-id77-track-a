// Reporter: after the run, convert each test's video into <gifDir>/<TC-ID>.gif
// (central README limits: GIF 10 fps · 960 px wide · <= 20 s · <= 3 MB) and write a JSON of
// per-test results that report.mjs turns into TEST-REPORT.md.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const MAX_BYTES = 3 * 1024 * 1024;

function duration(file) {
  const out = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  return parseFloat(String(out)) || 0;
}

function toGif(video, gif) {
  const d = duration(video);
  const start = Math.max(0, d - 20); // keep the last 20 s: the part with the result on screen
  for (const colors of [128, 64, 32]) {
    execFileSync("ffmpeg", ["-y", "-v", "error", "-ss", String(start), "-i", video, "-t", "20",
      "-vf", `fps=10,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=${colors}:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`,
      gif]);
    if (statSync(gif).size <= MAX_BYTES) return { bytes: statSync(gif).size, seconds: Math.min(d, 20) };
  }
  throw new Error(`${gif} is still over 3 MB`);
}

export default class GifReporter {
  constructor(opts) {
    this.gifDir = path.resolve(opts.gifDir);
    this.resultsFile = path.resolve(opts.resultsFile);
    this.items = [];
  }

  onTestEnd(test, result) {
    const id = (test.title.match(/^(TC-[A-Z0-9]+-\d+)/) || [])[1];
    const video = result.attachments.find((a) => a.name === "video")?.path;
    this.items.push({ id, title: test.title, file: path.basename(test.location.file), status: result.status,
      durationMs: result.duration, error: result.error?.message?.split("\n")[0] || null, video });
  }

  async onEnd() {
    mkdirSync(this.gifDir, { recursive: true });
    mkdirSync(path.dirname(this.resultsFile), { recursive: true });
    for (const it of this.items) {
      if (!it.id || !it.video || !existsSync(it.video)) continue;
      const gif = path.join(this.gifDir, `${it.id}.gif`);
      try {
        Object.assign(it, toGif(it.video, gif), { gif: path.relative(path.dirname(this.resultsFile), gif) });
      } catch (e) {
        it.gifError = String(e.message || e);
      }
      delete it.video;
    }
    writeFileSync(this.resultsFile, JSON.stringify({ finished: new Date().toISOString(), tests: this.items }, null, 2));
    const pass = this.items.filter((i) => i.status === "passed").length;
    console.log(`\nGIF reporter: ${pass}/${this.items.length} passed · GIFs in ${this.gifDir}`);
  }
}
