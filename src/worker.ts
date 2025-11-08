import { parentPort, workerData } from "worker_threads";
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";

type WorkerConfig = {
  prefix: string;
  caseInsensitive: boolean;
  workerIndex: number;
};

function toComparable(s: string, caseInsensitive: boolean): string {
  return caseInsensitive ? s.toLowerCase() : s;
}

function run() {
  const { prefix, caseInsensitive, workerIndex } = workerData as WorkerConfig;
  const target = toComparable(prefix, caseInsensitive);

  let attempts = 0;
  const progressInterval = 100_000; 

  while (true) {
    const keypair = Keypair.generate();
    const address = keypair.publicKey.toBase58();
    attempts++;

    if (toComparable(address.slice(0, target.length), caseInsensitive) === target) {
      const secretKeyBytes = Array.from(keypair.secretKey); 
      const secretKeyBase58 = bs58.encode(keypair.secretKey);

      parentPort?.postMessage({
        type: "found",
        publicKey: address,
        secretKeyJson: JSON.stringify(secretKeyBytes),
        secretKeyBase58,
        workerIndex,
        totalAttempts: attempts,
      });
      return;
    }

    if (attempts % progressInterval === 0) {
      parentPort?.postMessage({
        type: "progress",
        workerIndex,
        attempts,
      });
    }
  }
}

run();


