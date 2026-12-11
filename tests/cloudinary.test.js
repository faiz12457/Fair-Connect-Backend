import { test, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { Writable } from "node:stream";
import { v2 as cloudinary } from "cloudinary";
import { resumeStorage } from "../fileUploads/cloudnary.js";

afterEach(() => mock.restoreAll());
function configure() {
  mock.method(cloudinary, "config", () => ({}));
  // Test-only values; no real requests are made.
  process.env.CLOUD_NAME = "test-cloud";
  process.env.CLOUDINARY_API_KEY = "test-key";
  process.env.CLOUDINARY_API_SECRET = "test-secret";
}
test("Cloudinary adapter streams raw authenticated PDF with a unique ID", async () => {
  configure();
  const ids = [];
  mock.method(cloudinary.uploader, "upload_stream", (options, callback) => {
    assert.equal(options.resource_type, "raw");
    assert.equal(options.type, "authenticated");
    assert.equal(options.overwrite, false);
    assert.match(options.public_id, /^student-resumes\/[a-f0-9-]+\.pdf$/);
    ids.push(options.public_id);
    return new Writable({ write(chunk, encoding, done) {
      assert.equal(chunk.toString(), "test-buffer");
      callback(null, { public_id: options.public_id });
      done();
    } });
  });
  await resumeStorage.upload(Buffer.from("test-buffer"));
  await resumeStorage.upload(Buffer.from("test-buffer"));
  assert.notEqual(ids[0], ids[1]);
});

test("Cloudinary adapter deletes with correct asset type and creates five-minute link", async () => {
  configure();
  mock.method(cloudinary.uploader, "destroy", async (id, options) => {
    assert.equal(id, "student-resumes/test.pdf");
    assert.deepEqual(options, { resource_type: "raw", type: "authenticated", invalidate: true });
  });
  mock.method(cloudinary.utils, "private_download_url", (id, format, options) => {
    assert.equal(id, "student-resumes/test.pdf");
    assert.equal(format, "");
    assert.equal(options.resource_type, "raw");
    assert.equal(options.type, "authenticated");
    assert.equal(options.attachment, true);
    assert.ok(Math.abs(options.expires_at - Date.now() / 1000 - 300) < 2);
    return "https://example.com/signed";
  });
  await resumeStorage.remove("student-resumes/test.pdf");
  assert.equal(resumeStorage.download("student-resumes/test.pdf").url, "https://example.com/signed");
});

test("Cloudinary upload errors are propagated", async () => {
  configure();
  mock.method(cloudinary.uploader, "upload_stream", (options, callback) =>
    new Writable({ write(chunk, encoding, done) { callback(new Error("Upload failed")); done(); } }));
  await assert.rejects(resumeStorage.upload(Buffer.from("test")), /Upload failed/);
});
