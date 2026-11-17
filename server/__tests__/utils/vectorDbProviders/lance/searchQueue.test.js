/* eslint-env jest, node */
process.env.STORAGE_DIR = __dirname;
process.env.NODE_ENV = "test";
const {
  runSerial,
} = require("../../../../utils/vectorDbProviders/lance/searchQueue");

const { LanceDb } = require("../../../../utils/vectorDbProviders/lance");

const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

describe("LanceDb.performSimilaritySearch", () => {
  test("never scans the table for two searches at the same time", async () => {
    let running = 0;
    let maxRunning = 0;
    const scan = async () => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      await tick();
      running--;
      return { contextTexts: [], sourceDocuments: [], scores: [] };
    };
    const db = new LanceDb();
    db.connect = async () => ({ client: {} });
    db.namespaceExists = async () => true;
    db.rerankedSimilarityResponse = scan;
    db.similarityResponse = scan;
    const LLMConnector = { embedTextInput: async () => [0.1, 0.2] };

    await Promise.all(
      [true, false, true, false].map((rerank) =>
        db.performSimilaritySearch({
          namespace: "workspace",
          input: "vraag",
          LLMConnector,
          rerank,
        })
      )
    );

    expect(maxRunning).toBe(1);
  });
});

describe("runSerial", () => {
  test("runs tasks one at a time, in the order they were queued", async () => {
    let running = 0;
    let maxRunning = 0;
    const started = [];
    const task = (id) => async () => {
      started.push(id);
      running++;
      maxRunning = Math.max(maxRunning, running);
      await tick();
      running--;
      return id;
    };

    const results = await Promise.all(
      [1, 2, 3, 4].map((id) => runSerial(task(id)))
    );

    expect(maxRunning).toBe(1);
    expect(started).toEqual([1, 2, 3, 4]);
    expect(results).toEqual([1, 2, 3, 4]);
  });

  test("a failing task rejects for its own caller only and does not block the queue", async () => {
    const failing = runSerial(async () => {
      throw new Error("scan failed");
    });
    const next = runSerial(async () => "ok");

    await expect(failing).rejects.toThrow("scan failed");
    await expect(next).resolves.toBe("ok");
  });

  test("a task that throws synchronously is reported as a rejection", async () => {
    const failing = runSerial(() => {
      throw new Error("sync failure");
    });

    await expect(failing).rejects.toThrow("sync failure");
    await expect(runSerial(async () => 1)).resolves.toBe(1);
  });
});
