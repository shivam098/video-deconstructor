import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKILL_NAME = 'video-production-deconstructor';
const CANONICAL_SKILL = path.join(PKG_ROOT, 'skills', SKILL_NAME);

const MCP_ENTRY = {
  command: 'npx',
  args: ['-y', 'github:shivam098/video-deconstructor', 'mcp'],
};

const CURSOR_RULE = `---
description: Reverse-engineer how a YouTube or local video was built (pacing, A/V sync, design system, motion curves, transitions, and recreation recipe) using video-deconstructor.
globs:
alwaysApply: false
---

Follow \`.cursor/skills/video-production-deconstructor/SKILL.md\` (or \`skills/video-production-deconstructor/SKILL.md\`) when asked to analyze or recreate a video's production style, animation, pacing, or transitions.
`;

const AGENT_INSTRUCTIONS = `# video-deconstructor — Agent Instructions

Use the \`video-production-deconstructor\` skill (\`.github/skills/\`, \`.claude/skills/\`, \`.cursor/skills/\`, \`.agents/skills/\`) and the \`video-deconstructor\` MCP server (or \`node bin/cli.mjs\`) to analyze videos in three passes: structure & pacing, visual design system, and high-fps motion/transitions.
`;

const COPILOT_SETUP = `name: "Copilot Setup Steps"

on:
  workflow_dispatch:
  push:
    paths:
      - .github/workflows/copilot-setup-steps.yml

jobs:
  copilot-setup-steps:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - name: Install ffmpeg and yt-dlp
        run: |
          sudo apt-get update
          sudo apt-get install -y ffmpeg python3-pip
          python3 -m pip install --user -U yt-dlp || true
`;

function copySkill(dest) {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(CANONICAL_SKILL, dest, { recursive: true });
}

function mergeJson(filePath, fn) {
  let obj = {};
  if (fs.existsSync(filePath)) {
    try { obj = JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch { obj = {}; }
  }
  const next = fn(obj) || obj;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(next, null, 2) + '\n', 'utf8');
}

export function installDeconstructorSkill({ global = true, dir = null, targets = ['copilot', 'claude', 'cursor', 'agents'], homeDir = os.homedir(), withMcp = false } = {}) {
  if (dir && !global) {
    const root = path.resolve(dir);
    const written = [];
    const writeIfMissing = (rel, content) => {
      const p = path.join(root, rel);
      if (!fs.existsSync(p)) {
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, content, 'utf8');
        written.push(p);
      }
    };
    if (targets.includes('copilot')) {
      const d = path.join(root, '.github', 'skills', SKILL_NAME);
      copySkill(d); written.push(d);
      writeIfMissing('.github/copilot-instructions.md', AGENT_INSTRUCTIONS);
      writeIfMissing('.github/workflows/copilot-setup-steps.yml', COPILOT_SETUP);
      const vs = path.join(root, '.vscode', 'mcp.json');
      mergeJson(vs, (c) => { c.servers ??= {}; c.servers['video-deconstructor'] ??= { type: 'stdio', ...MCP_ENTRY }; return c; });
      written.push(vs);
    }
    if (targets.includes('claude')) {
      const d = path.join(root, '.claude', 'skills', SKILL_NAME);
      copySkill(d); written.push(d);
      writeIfMissing('CLAUDE.md', AGENT_INSTRUCTIONS);
      const m = path.join(root, '.mcp.json');
      mergeJson(m, (c) => { c.mcpServers ??= {}; c.mcpServers['video-deconstructor'] ??= { ...MCP_ENTRY }; return c; });
      written.push(m);
    }
    if (targets.includes('cursor')) {
      const d = path.join(root, '.cursor', 'skills', SKILL_NAME);
      copySkill(d); written.push(d);
      writeIfMissing(`.cursor/rules/${SKILL_NAME}.mdc`, CURSOR_RULE);
      const m = path.join(root, '.cursor', 'mcp.json');
      mergeJson(m, (c) => { c.mcpServers ??= {}; c.mcpServers['video-deconstructor'] ??= { ...MCP_ENTRY }; return c; });
      written.push(m);
    }
    if (targets.includes('agents')) {
      const d = path.join(root, '.agents', 'skills', SKILL_NAME);
      copySkill(d); written.push(d);
      writeIfMissing('AGENTS.md', AGENT_INSTRUCTIONS);
    }
    return { scope: 'workspace', root, written };
  }

  const map = {
    copilot: path.join(homeDir, '.copilot', 'skills', SKILL_NAME),
    claude: path.join(homeDir, '.claude', 'skills', SKILL_NAME),
    cursor: path.join(homeDir, '.cursor', 'skills', SKILL_NAME),
    agents: path.join(homeDir, '.agents', 'skills', SKILL_NAME),
  };
  const installed = [];
  for (const t of targets) {
    if (!map[t]) continue;
    copySkill(map[t]);
    installed.push({ target: t, path: map[t] });
  }
  const mcpUpdated = [];
  if (withMcp) {
    if (targets.includes('copilot')) {
      const p = path.join(homeDir, '.copilot', 'mcp-config.json');
      mergeJson(p, (c) => { c.mcpServers ??= {}; c.mcpServers['video-deconstructor'] ??= { type: 'local', ...MCP_ENTRY, tools: ['*'] }; return c; });
      mcpUpdated.push(p);
    }
    if (targets.includes('cursor')) {
      const p = path.join(homeDir, '.cursor', 'mcp.json');
      mergeJson(p, (c) => { c.mcpServers ??= {}; c.mcpServers['video-deconstructor'] ??= { ...MCP_ENTRY }; return c; });
      mcpUpdated.push(p);
    }
  }
  return { scope: 'global', installed, mcpUpdated };
}
