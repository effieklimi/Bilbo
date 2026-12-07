import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";

const sourcePath = fileURLToPath(new URL("../src/diary/files.ts", import.meta.url));

// Exercise discovery against real files, isolating Tauri mocks from the other tests.
function runScenario(scenario: string) {
  const result = Bun.spawnSync([process.execPath, "--eval", `
    import { mock } from "bun:test";
    import * as fs from "node:fs/promises";
    import * as path from "node:path";
    import { tmpdir } from "node:os";
    mock.module("@tauri-apps/api/path", () => ({join: async (...parts) => path.join(...parts)}));
    mock.module("@tauri-apps/plugin-fs", () => ({
      readDir: async p => (await fs.readdir(p, {withFileTypes: true})).map(e => ({name: e.name, isFile: e.isFile(), isDirectory: e.isDirectory()})),
      stat: async p => { const s = await fs.stat(p); return {birthtime: s.birthtime, mtime: s.mtime, size: s.size}; },
    }));
    const api = await import(${JSON.stringify(sourcePath)});
    const root = await fs.mkdtemp(path.join(tmpdir(), "bilbo-notes-test-"));
    try { ${scenario} } finally { await fs.rm(root, {recursive: true, force: true}); }
  `], { stdout: "pipe", stderr: "pipe" });
  if (result.exitCode !== 0) throw new Error(new TextDecoder().decode(result.stderr));
  return JSON.parse(new TextDecoder().decode(result.stdout));
}

test("pinned notes remain undated, searchable by title, and separate from diary files", () => {
  const result = runScenario(`
    await fs.mkdir(path.join(root, "pinned"));
    await fs.mkdir(path.join(root, "other"));
    await fs.writeFile(path.join(root, "7-12-2026.md"), "daily");
    await fs.writeFile(path.join(root, "old note.md"), "legacy");
    await fs.writeFile(path.join(root, "pinned", "7-12-2026.md"), "an undated note with a date-like title");
    await fs.writeFile(path.join(root, "pinned", "Ideas.markdown"), "#ideas");
    await fs.writeFile(path.join(root, "pinned", "ignore.txt"), "ignore");
    await fs.writeFile(path.join(root, "other", "private.md"), "ignore");
    const files = await api.readWorkspaceFiles(root);
    console.log(JSON.stringify(files.map(f => ({name:f.name, pinned:!!f.pinned, date:f.diaryDate?.dateKey ?? null, label:api.formatMarkdownFileDate(f), aliases:api.markdownDateAliases(f)}))));
  `);
  expect(result).toHaveLength(4);
  expect(result.find((file: any) => file.pinned && file.name === "7-12-2026.md"))
    .toMatchObject({ date: null, label: "7-12-2026", aliases: [] });
  expect(result.find((file: any) => file.name === "Ideas.markdown"))
    .toMatchObject({ pinned: true, date: null, label: "Ideas", aliases: [] });
  expect(result.find((file: any) => !file.pinned && file.name === "7-12-2026.md").date).toBe("2026-12-07");
  expect(result.find((file: any) => file.name === "old note.md").pinned).toBe(false);
});

test("an existing diary loads without creating a pinned directory", () => {
  const result = runScenario(`
    await fs.writeFile(path.join(root, "7-12-2026.md"), "daily");
    console.log(JSON.stringify({files:(await api.readWorkspaceFiles(root)).length, entries:await fs.readdir(root)}));
  `);
  expect(result).toEqual({ files: 1, entries: ["7-12-2026.md"] });
});

test("note titles cannot escape the pinned directory or produce invalid filenames", () => {
  const result = runScenario(`
    const titles = ["", "  ", "../secret", "a/b", "a\\\\b", ".", "..", "a:b", "a\\u0000b", "x".repeat(241)];
    console.log(JSON.stringify({
      rejected: titles.map(title => {try {api.pinnedNoteFileName(title); return false;} catch {return true;}}),
      valid: api.pinnedNoteFileName("  Reading list 📚  "),
    }));
  `);
  expect(result.rejected.every(Boolean)).toBe(true);
  expect(result.valid).toBe("Reading list 📚.md");
});

test("pinned notes sort by last edit, with a stable alphabetical tie break", () => {
  const result = runScenario(`
    const file = (name, modified) => ({name, createdAt:new Date(1), modifiedAt:modified ? new Date(modified) : null});
    console.log(JSON.stringify([file("Z.md", 20), file("Old.md", null), file("A.md", 20), file("New.md", 30)].sort(api.comparePinnedNotes).map(f => f.name)));
  `);
  expect(result).toEqual(["New.md", "A.md", "Z.md", "Old.md"]);
});
