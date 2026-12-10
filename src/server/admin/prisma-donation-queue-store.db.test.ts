import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const dotenv = require("dotenv");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { existsSync, readFileSync } = require("node:fs");
  const hasLocalEnv = existsSync(".env.local");
  if (hasLocalEnv) process.loadEnvFile(".env.local");
  const localEnv = hasLocalEnv ? dotenv.parse(readFileSync(".env.local")) : {};
  const databaseUrl =
    localEnv.DIRECT_URL ||
    localEnv.DATABASE_URL ||
    process.env.DIRECT_URL ||
    process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("Set DIRECT_URL or DATABASE_URL in .env.local or the CI environment");
  }
  process.env.DATABASE_URL = databaseUrl;
});

vi.mock("server-only", () => ({}));

import { prisma } from "@/server/db";
import { prismaDonationQueueStore } from "@/server/admin/prisma-donation-queue-store";

// Real database. The mocked store test pins the call; this file proves the escaped
// search matches the right ROWS of the donation queue: %, _ and \ match themselves in
// the food name, % in the business name and (when there is no business name) in the
// full name. Every seeded text carries one random marker and every search starts with
// it, so other rows in the same database can never change an assertion. Raw INSERTs
// write no append-only rows, so the cleanup is plain DELETEs of the recorded ids.
// Not covered here: the sort, the paging and the category filter.
const MARKER = randomUUID().replace(/-/g, "").slice(0, 12);
const PHONE = "+639123456789";
const CATEGORY_ID = 3;
const userIds: string[] = [];
const donationIds: string[] = [];
let addressId = "";

async function addDonor(
  fullName: string,
  donorType: "ESTABLISHMENT" | "INDIVIDUAL",
  businessName: string | null,
) {
  const email = `zz-${MARKER}-${userIds.length}@example.com`;
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    INSERT INTO users (role, status, full_name, email, contact_number, donor_type, business_name, address_id)
    VALUES ('DONOR'::user_role, 'ACTIVE'::account_status, ${fullName}, ${email}, ${PHONE},
            ${donorType}::donor_type, ${businessName}, ${addressId}::uuid)
    RETURNING id`;
  userIds.push(rows[0].id);
  return rows[0].id;
}

async function addPosted(donorId: string, foodName: string) {
  const token = randomBytes(32).toString("base64url");
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    INSERT INTO donations (donor_id, food_category_id, food_name, portions, status, pickup_address_id,
                           pickup_start, pickup_end, posted_at, qr_token)
    VALUES (${donorId}::uuid, ${CATEGORY_ID}, ${foodName}, 10, 'POSTED', ${addressId}::uuid,
            now() + interval '1 day', now() + interval '2 day', now(), ${token})
    RETURNING id`;
  donationIds.push(rows[0].id);
}

async function foodNamesFor(nameQuery: string) {
  const page = await prismaDonationQueueStore.findDonationQueue({
    foodCategoryId: null,
    nameQuery,
    order: "asc",
    skip: 0,
    take: 50,
  });
  expect(page.total).toBe(page.rows.length);
  // The category list ignores the search and covers the whole queue, so other rows can
  // add categories: only check that ours is in it.
  expect(page.categories.map((category) => category.id)).toContain(CATEGORY_ID);
  return page.rows.map((row) => row.foodName).sort();
}

beforeAll(async () => {
  const addressRows = await prisma.$queryRaw<{ id: string }[]>`
    INSERT INTO addresses (street_line1, city, latitude, longitude)
    VALUES ('1 Test St', 'Manila', 14.5995, 120.9842)
    RETURNING id`;
  addressId = addressRows[0].id;

  const neutral = await addDonor(`Owner ${MARKER} N`, "ESTABLISHMENT", `${MARKER} Neutral Kitchen`);
  const cafeA = await addDonor(`Owner ${MARKER} A`, "ESTABLISHMENT", `${MARKER} Cafe 10% Co`);
  const cafeC = await addDonor(`Owner ${MARKER} C`, "ESTABLISHMENT", `${MARKER} Cafe 100 Co`);
  const anaB = await addDonor(`${MARKER} Ana 5% Cruz`, "INDIVIDUAL", null);
  const anaD = await addDonor(`${MARKER} Ana 50 Cruz`, "INDIVIDUAL", null);

  for (const food of [
    `${MARKER} 50% off`,
    `${MARKER} 500 off`,
    `${MARKER} a_c`,
    `${MARKER} abc`,
    `${MARKER} x\\y`,
  ]) {
    await addPosted(neutral, food);
  }
  await addPosted(cafeA, `${MARKER} dish a`);
  await addPosted(cafeC, `${MARKER} dish c`);
  await addPosted(anaB, `${MARKER} dish b`);
  await addPosted(anaD, `${MARKER} dish d`);
});

afterAll(async () => {
  try {
    await prisma.$executeRaw`DELETE FROM donations WHERE id = ANY(${donationIds}::uuid[])`;
    await prisma.$executeRaw`DELETE FROM users WHERE id = ANY(${userIds}::uuid[])`;
    if (addressId) {
      await prisma.$executeRaw`DELETE FROM addresses WHERE id = ${addressId}::uuid`;
    }
  } finally {
    await prisma.$disconnect();
  }
});

describe("prismaDonationQueueStore search on real rows", () => {
  it("matches a typed % literally in the food name", async () => {
    expect(await foodNamesFor(`${MARKER} 50%`)).toEqual([`${MARKER} 50% off`]);
  });

  it("matches a typed _ literally in the food name", async () => {
    expect(await foodNamesFor(`${MARKER} a_c`)).toEqual([`${MARKER} a_c`]);
  });

  it("matches a typed backslash literally in the food name", async () => {
    expect(await foodNamesFor(`${MARKER} x\\y`)).toEqual([`${MARKER} x\\y`]);
  });

  it("matches a typed % literally in the business name", async () => {
    expect(await foodNamesFor(`${MARKER} Cafe 10%`)).toEqual([`${MARKER} dish a`]);
  });

  it("matches a typed % literally in the full name when there is no business name", async () => {
    expect(await foodNamesFor(`${MARKER} Ana 5%`)).toEqual([`${MARKER} dish b`]);
  });
});
