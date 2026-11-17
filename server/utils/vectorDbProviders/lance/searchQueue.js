// Greenberry: run LanceDB searches one at a time. Our table has no vector index, so every search scans the whole
// vector column (598k chunks x 1536 dims = 3.7 GB on 2026-11-17). Three or four searches in the same second - what an
// MCP client sends when it fans out its queries - pushed the server process past the VM's 7.6 GB and the kernel
// OOM-killed it (48 times between 2026-10-08 and 2026-11-17). One search takes 4-5 s, so waiting in line is cheap.

let tail = Promise.resolve();

/**
 * Runs `task` after every earlier queued task has settled. A failing task only rejects for its own caller.
 * @template T
 * @param {() => Promise<T>|T} task
 * @returns {Promise<T>}
 */
function runSerial(task) {
  const run = tail.then(task);
  tail = run.catch(() => {});
  return run;
}

module.exports = { runSerial };
