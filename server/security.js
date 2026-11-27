import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const fail = (statusCode, message) =>
  Object.assign(new Error(message), { statusCode });
export const text = (value, max) =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;
export const validDate = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;
export function passwordHash(password, salt = randomBytes(16).toString("hex")) {
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}
export function passwordMatches(password, hash) {
  const [salt, expected] = String(hash || "").split(":");
  if (!salt || !expected) return false;
  const actual = Buffer.from(
    passwordHash(password, salt).split(":")[1],
    "hex",
  );
  const stored = Buffer.from(expected, "hex");
  return (
    actual.length === stored.length && timingSafeEqual(actual, stored)
  );
}
export async function transaction(db, work) {
  return db.transaction(work);
}
