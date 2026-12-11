import { v2 as cloudinary } from "cloudinary";
import { unlink } from "node:fs/promises";
import crypto from "node:crypto";
import dotenv from "dotenv";
dotenv.config();

function configureCloudinary() {
  const { CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
    throw new Error("Cloudinary is not configured.");
  }
  cloudinary.config({ cloud_name: CLOUD_NAME, api_key: CLOUDINARY_API_KEY, api_secret: CLOUDINARY_API_SECRET, secure: true });
}

export const uploadOnCloudinary = async (localFilePath) => {
  if (!localFilePath) return null;
  try {
    configureCloudinary();
    return await cloudinary.uploader.upload(localFilePath, { resource_type: "auto" });
  } finally {
    await unlink(localFilePath).catch((error) => {
      if (error.code !== "ENOENT") console.error("Temporary upload file cleanup failed.");
    });
  }
};

export const resumeStorage = {
  upload(buffer) {
    configureCloudinary();
    return new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream({
        resource_type: "raw", type: "authenticated", overwrite: false,
        public_id: `student-resumes/${crypto.randomUUID()}.pdf`,
        timeout: 60000,
      }, (error, result) => error ? reject(error) : resolve(result));
      stream.on("error", reject);
      stream.end(buffer);
    });
  },
  async remove(publicId) {
    configureCloudinary();
    await cloudinary.uploader.destroy(publicId, { resource_type: "raw", type: "authenticated", invalidate: true });
  },
  download(publicId) {
    configureCloudinary();
    const expiresAt = Math.floor(Date.now() / 1000) + 300;
    const url = cloudinary.utils.private_download_url(publicId, "", {
      resource_type: "raw", type: "authenticated", attachment: true, expires_at: expiresAt,
    });
    return { url, expiresAt: new Date(expiresAt * 1000).toISOString() };
  },
};
