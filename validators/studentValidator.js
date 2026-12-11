import ApiError from "../utils/ApiError.js";

function invalid(message) {
  throw new ApiError(400, message);
}

function object(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    invalid(`${label} must be a JSON object.`);
  }
}

function string(value, field) {
  if (typeof value !== "string") invalid(`${field} must be a string.`);
  return value.trim();
}

function strings(value, field) {
  if (!Array.isArray(value)) invalid(`${field} must be an array of strings.`);
  return value.map((item) => {
    const result = string(item, field);
    if (!result) invalid(`${field} entries must not be empty.`);
    return result;
  });
}

function url(value, field) {
  const result = string(value, field);
  if (!result) return result;
  try {
    const parsed = new URL(result);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) {
      throw new Error();
    }
  } catch {
    invalid(`${field} must be an HTTP or HTTPS URL without credentials, or an empty string.`);
  }
  return result;
}

const profileFields = {
  name(value) {
    const result = string(value, "name");
    if (!result) invalid("name is required.");
    return result;
  },
  phone(value) {
    const result = string(value, "phone");
    if (result && !/^\+?\d{7,15}$/.test(result)) {
      invalid("phone must contain 7 to 15 digits, optionally prefixed with +, or be empty.");
    }
    return result;
  },
  batch: string,
  semester(value) {
    if (!Number.isInteger(value) || value < 1 || value > 8) invalid("semester must be an integer from 1 to 8.");
    return value;
  },
  cgpa(value) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 4) {
      invalid("cgpa must be a number from 0 to 4.");
    }
    return value;
  },
  skills: strings,
  certifications: strings,
  bio: string,
  fyp: { title: string, abstract: string, stack: strings, supervisor: string },
  links: { github: url, linkedin: url, portfolio: url },
};

function collect(body, fields, prefix = "") {
  object(body, prefix || "Request body");
  const update = {};
  for (const [key, value] of Object.entries(body)) {
    if (!Object.hasOwn(fields, key)) invalid(`Field ${prefix}${key} is not allowed.`);
    const validator = fields[key];
    const path = `${prefix}${key}`;
    if (typeof validator === "function") update[path] = validator(value, path);
    else Object.assign(update, collect(value, validator, `${path}.`));
  }
  return update;
}

export function validateProfileUpdate(body, { onboarding = false } = {}) {
  const update = collect(body, profileFields);
  if (!onboarding && !Object.keys(update).length) invalid("Provide at least one profile field to update.");
  return update;
}

export function validatePrivacyUpdate(body) {
  const boolean = (value, field) => {
    if (typeof value !== "boolean") invalid(`${field} must be a boolean.`);
    return value;
  };
  const update = collect(body, {
    showCgpa: boolean,
    showLinks: boolean,
    hiddenFairs(value) {
      if (!Array.isArray(value) || value.some((id) => typeof id !== "string" || !/^[a-f0-9]{24}$/i.test(id))) {
        invalid("hiddenFairs must be an array of 24-character hexadecimal ObjectIds.");
      }
      return value;
    },
  }, "privacy.");
  if (!Object.keys(update).length) invalid("Provide at least one privacy setting to update.");
  return update;
}
