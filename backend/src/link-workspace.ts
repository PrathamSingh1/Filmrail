import { db } from "./lib/db.js";
import { inspectAccount, provider } from "./service/accounts.js";
import { copyFile, mkdir, constants } from "node:fs/promises";
import { join } from "node:path";

const model = provider.parse(process.argv[2]);
const { email } = await inspectAccount(model);
if (!email) throw Error("Sign in with " + model + " first.");
try {
  const { id: ownerId } = await db.account.upsert({
    where: { email },
    create: { email },
    update: {},
  });
  const assignment = { where: { ownerId: null }, data: { ownerId } };
  const results = await db.$transaction([
    db.folder.updateMany(assignment),
    db.project.updateMany(assignment),
    db.asset.updateMany(assignment),
  ]);
  for (const slot of ["global", "user-style"]) {
    const dir = join("skills", ownerId, slot);
    await mkdir(dir, { recursive: true });
    try {
      await copyFile(
        join("skills", slot, "SKILL.md"),
        join(dir, "SKILL.md"),
        constants.COPYFILE_EXCL,
      );
    } catch (e) {
      if (
        !["ENOENT", "EEXIST"].includes((e as NodeJS.ErrnoException).code ?? "")
      )
        throw e;
    }
  }
  console.log(
    "Linked folders, projects and assets to the signed-in " +
      model +
      " account:",
    results.map((r) => r.count),
  );
} finally {
  await db.$disconnect();
}
