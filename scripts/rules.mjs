import {
  generateKeyPairSync,
  createPrivateKey,
  createPublicKey,
  createHash,
  sign,
} from "node:crypto";
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const root = fileURLToPath(new URL("../", import.meta.url));
const privateFile =
  process.env.SCAMSHIELD_RULE_SIGNING_KEY ??
  path.join(
    process.env.LOCALAPPDATA ?? path.join(homedir(), ".local/share"),
    "ScamShield AI/rule-signing/private.pem",
  );
const trustedFile = path.join(root, "resources/updates/trusted-keys.v1.json");
const domain = Buffer.from("ScamShield AI offline rules v1\n", "utf8");
const [command, input, output] = process.argv.slice(2);
if (command === "init") {
  for (const file of [privateFile, trustedFile]) {
    try {
      await access(file);
      throw new Error(
        "A signing identity or public trust file already exists. Back it up; use an explicit reviewed key-rotation workflow instead of init.",
      );
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  const pair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  await mkdir(path.dirname(privateFile), { recursive: true });
  await mkdir(path.dirname(trustedFile), { recursive: true });
  // Exclusive creation protects an existing signing identity from replacement.
  await writeFile(
    privateFile,
    pair.privateKey.export({ type: "pkcs8", format: "pem" }),
    { flag: "wx", mode: 0o600 },
  );
  const id =
    "scamshield-local-" +
    createHash("sha256")
      .update(pair.publicKey.export({ type: "spki", format: "der" }))
      .digest("hex")
      .slice(0, 16);
  await writeFile(
    trustedFile,
    JSON.stringify(
      {
        format: 1,
        keys: [
          {
            id,
            spki: pair.publicKey
              .export({ type: "spki", format: "der" })
              .toString("base64"),
          },
        ],
      },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
  console.log(
    "Created the local signing identity. Back up the ignored private key securely; commit only the public trust file.",
  );
} else if (command === "sign" && input && output) {
  const raw = await readFile(path.resolve(input));
  if (raw.length > 64 * 1024) throw new Error("Payload exceeds 64 KiB.");
  const data = JSON.parse(raw.toString("utf8"));
  if (
    data.format !== 1 ||
    !Number.isSafeInteger(data.sequence) ||
    data.sequence < 1
  )
    throw new Error(
      "Provide a version 1 release payload with a positive sequence.",
    );
  const key = createPrivateKey(await readFile(privateFile));
  const publicDer = createPublicKey(key)
    .export({ type: "spki", format: "der" })
    .toString("base64");
  const trusted = JSON.parse(await readFile(trustedFile, "utf8")).keys.find(
    (k) => k.spki === publicDer,
  );
  if (!trusted)
    throw new Error("Private key does not match the bundled trust file.");
  const envelope = {
    format: 1,
    keyId: trusted.id,
    payload: raw.toString("base64"),
    sha256: createHash("sha256").update(raw).digest("hex"),
    signature: sign("sha256", Buffer.concat([domain, raw]), {
      key,
      dsaEncoding: "ieee-p1363",
    }).toString("base64"),
  };
  await writeFile(
    path.resolve(output),
    JSON.stringify(envelope, null, 2) + "\n",
    { flag: "wx" },
  );
  console.log(
    "Signed rule data written. Importers still enforce schema, engine compatibility, dates and rollback checks.",
  );
} else if (command === "example" && input) {
  const rules = JSON.parse(
    await readFile(
      path.join(root, "resources/fraud-rules/english.v1.json"),
      "utf8",
    ),
  );
  const multilingual = JSON.parse(
    await readFile(
      path.join(root, "resources/fraud-rules/multilingual.v1.json"),
      "utf8",
    ),
  );
  const now = new Date();
  const release = {
    format: 1,
    engineVersion: rules.version,
    sequence: 1,
    issuedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 180 * 86400000).toISOString(),
    pack: {
      version: "1.0.1",
      weights: { "url-http": 6 },
      languages: multilingual.languages,
    },
  };
  await writeFile(
    path.resolve(input),
    JSON.stringify(release, null, 2) + "\n",
    { flag: "wx" },
  );
  console.log(
    "Example release payload written: HTTP contribution changes from 5 to 6. Review before signing; it is synthetic demonstration data.",
  );
} else
  throw new Error(
    "Usage: node scripts/rules.mjs init | example <new-release.json> | sign <release.json> <new-output.rules.json>",
  );
