import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { createServer } from "node:net";
import mongoose from "mongoose";

const binary = process.env.TEST_MONGOD ?? "C:/Program Files/MongoDB/Server/8.0/bin/mongod.exe";
export const available = existsSync(binary);

// Each run gets an empty data directory. Never read a connection string from .env.
export async function startReplica(registerCleanup) {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const dir = mkdtempSync(join(tmpdir(), "fairconnect-test-"));
  const host = "127.0.0.1:" + port;
  const child = spawn(binary, ["--bind_ip", "127.0.0.1", "--port", String(port),
    "--dbpath", dir, "--replSet", "test", "--logpath", join(dir, "mongo.log")],
    { windowsHide: true, stdio: "ignore" });
  registerCleanup(async () => {
    await mongoose.disconnect();
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = once(child, "exit");
      child.kill();
      await stopped;
    }
    rmSync(dir, { recursive: true, maxRetries: 5, retryDelay: 200 });
  });
  const uri = "mongodb://" + host + "/recruiter_test";
  const client = new mongoose.mongo.MongoClient(uri + "?directConnection=true", { serverSelectionTimeoutMS: 40000 });
  try {
    await client.db("admin").command({ replSetInitiate: { _id: "test", members: [{ _id: 0, host }] } });
  } finally {
    await client.close();
  }
  await mongoose.connect(uri + "?replicaSet=test");
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
}
