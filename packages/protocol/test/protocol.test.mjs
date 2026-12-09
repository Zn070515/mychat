import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const schema = JSON.parse(readFileSync(join(root, "schema", "message.schema.json"), "utf8"));
const fixtures = JSON.parse(readFileSync(join(root, "fixtures", "messages.json"), "utf8"));

const validate = new Ajv2020({ allErrors: true }).compile(schema);

test("all message fixtures match the schema", () => {
  for (const fixture of fixtures) {
    assert.equal(validate(fixture), true, JSON.stringify(validate.errors));
  }
});

test("schema rejects a message without seq", () => {
  const invalid = { ...fixtures[0] };
  delete invalid.seq;
  assert.equal(validate(invalid), false);
});
