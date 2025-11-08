import os from "os";
import path from "path";
import { Worker } from "worker_threads";

const PREFIX = "s"; 
const THREADS = os.cpus().length -2;
const CASE_INSENSITIVE = true; 
const SHOW_PROGRESS = true;
const SHOW_WORKER_LINES = true;

async function main() {
  const prefix = PREFIX;
  const threads = Math.max(1, THREADS);
  const caseInsensitive = CASE_INSENSITIVE;

  console.log(
    `Searching for Solana address starting with "${prefix}" using ${threads} worker(s)${caseInsensitive ? " (case-insensitive)" : ""}...`
  );

  const workerScript = path.resolve(__dirname, "worker.js");
  const workers: Worker[] = [];
  let found = false;
  const startedAt = Date.now();
  const attemptsByWorker = new Map<number, number>();
  let lastTotalAttempts = 0;
  let progressTicker: NodeJS.Timeout | null = null;
  let printedLines = 0;

  const stopAll = async () => {
    await Promise.allSettled(workers.map((w) => w.terminate()));
  };

  if (SHOW_PROGRESS) {
    progressTicker = setInterval(() => {
      let total = 0;
      for (const v of attemptsByWorker.values()) total += v;
      const delta = total - lastTotalAttempts;
      lastTotalAttempts = total;
      const elapsed = (Date.now() - startedAt) / 1000;
      const rate = delta; 
      if (!SHOW_WORKER_LINES) {
        process.stdout.write(
          `\rAttempts: ${total.toLocaleString()} | Rate: ${rate.toLocaleString()}/s | Elapsed: ${elapsed.toFixed(1)}s   `
        );
      } else {
        const lines: string[] = [];
        lines.push(
          `Attempts: ${total.toLocaleString()} | Rate: ${rate.toLocaleString()}/s | Elapsed: ${elapsed.toFixed(1)}s`
        );
        for (let i = 0; i < threads; i++) {
          const attempts = attemptsByWorker.get(i) ?? 0;
          lines.push(`Worker ${i}: ${attempts.toLocaleString()}`);
        }
        const output = lines.join("\n");
        if (printedLines === 0) {
          process.stdout.write(output + "\n");
          printedLines = lines.length;
        } else {
          process.stdout.write(`\x1b[${printedLines}A`);
          process.stdout.write(output + "\n");
        }
      }
    }, 1000);
  }

  for (let i = 0; i < threads; i++) {
    const worker = new Worker(workerScript, {
      workerData: {
        prefix,
        caseInsensitive,
        workerIndex: i,
      },
    });

    worker.on("message", async (msg: any) => {
      if (msg && msg.type === "found" && !found) {
        found = true;
        const elapsedMs = Date.now() - startedAt;
        if (progressTicker) {
          clearInterval(progressTicker);
          progressTicker = null;
          process.stdout.write("\n");
        }
        console.log("Match found!");
        console.log(`Address: ${msg.publicKey}`);
        console.log(`SecretKey (JSON Uint8Array): ${msg.secretKeyJson}`);
        console.log(`SecretKey (base58): ${msg.secretKeyBase58}`);
        console.log(`Attempts: ~${msg.totalAttempts?.toLocaleString?.() ?? "N/A"}`);
        console.log(`Time: ${(elapsedMs / 1000).toFixed(2)}s`);
        await stopAll();
        process.exit(0);
      } else if (msg && msg.type === "progress") {
        if (SHOW_PROGRESS && typeof msg.workerIndex === "number" && typeof msg.attempts === "number") {
          attemptsByWorker.set(msg.workerIndex, msg.attempts);
        }
      }
    });

    worker.on("error", (err) => {
      if (!found) {
        console.error(`Worker ${i} error:`, err);
      }
    });

    worker.on("exit", (code) => {
      if (!found && code !== 0) {
        console.error(`Worker ${i} exited with code ${code}`);
      }
    });

    workers.push(worker);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

