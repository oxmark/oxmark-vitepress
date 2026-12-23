import assert from "node:assert/strict";
import { test } from "node:test";
import vue from "@shikijs/langs/vue";
import { createMarkdownRenderer, disposeMdItInstance, type MarkdownOptions } from "vitepress";
import { mermaid, oxmark } from "../src/index.ts";

/** Renders with VitePress's own Markdown renderer, which it keeps in a singleton. */
async function render(markdown: string, options: MarkdownOptions, env: object = { relativePath: "a.md" }): Promise<string> {
  disposeMdItInstance();
  const md = await createMarkdownRenderer(".", options);
  return md.render(markdown, env);
}

/** What `v-html` evaluates to. */
function diagram(html: string): string {
  const value = /v-html="([^"]*)"/.exec(html)![1]!;
  const entities: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&amp;": "&" };
  return JSON.parse(value.replace(/&(lt|gt|quot|amp);/g, (entity) => entities[entity]!));
}

const flowchart = "```mermaid\nflowchart LR\n  A[Start] --> B{ok?}\n```\n";

const blocks: Record<string, string> = {
  plain: "```ts\nconst a = 1\n\nconst b = `${a}` // <b> & \"c\"\n```",
  "no language": "```\na <b> {{ c }}\n\n~~~~\n```",
  uppercase: "```TS\nlet a = 1\n```",
  "trailing blank lines": "```js\nlet a\n\n\n```",
  empty: "```js\n```",
  lines: "```ts {1,3-4}\nlet a\nlet b\nlet c\nlet d\nlet e\n```",
  "lines without space": "```ts{2}\nlet a\nlet b\n```",
  "lines before a removed comment": "```ts {3}\n// [!code error]\nlet a\nlet b\n```",
  "lines around removed comments": "```html {1,4}\nlet a\n<!-- [!code focus:2] -->\nlet b\nlet c\n```",
  "lines out of range": "```ts {2-,9}\nlet a\nlet b\n```",
  "lines after a removed code comment": "```js {4}\nfetch(url, {\n  a: 1\n}); // [!code --]\nlet a\nlet b\n```",
  "lines around two notations": "```js {3}\n// [!code hl] [!code focus]\nlet a\nlet b\n```",
  "only a notation": "```js\n// [!code hl]\n```",
  "highlighted empty line": "```js {1-3}\nlet a\n\nlet b // [!code hl:3]\n\nlet c\n```",
  "line numbers": "```ts:line-numbers=5 {1}\nlet a\nlet b\n```",
  diff: "```js\nlet a // [!code --]\nlet b // [!code ++]\n```",
  focus: "```js\nlet a\nlet b // [!code focus]\n```",
  highlight: "```js\nlet a // [!code highlight]\nlet b // [!code hl]\n```",
  "error level": "```js\nlet a // [!code warning]\nlet b // [!code error]\n```",
  "several lines": "```js\n// [!code focus:2]\nlet a\nlet b\nlet c\n```",
  "code group": "::: code-group\n```js [a.js]\nlet a\n```\n```ts [b.ts]\nlet b\n```\n:::",
  html: '```html\n<span class="line highlight focused"><span style="color:red">a</span>\n</span><span class="line"></span></code>\n```',
  "vue interpolation": "```js-vue\nlet a = '{{ b }}' + {{ c }} + {{ b }} + mustache1z\n```",
  "c++": "```c++\nint main() { return 0; }\n```",
  tildes: "```md\n~~~js\nlet a\n~~~\n~~~~~\n```",
  "in a list": "- a\n\n  ```js\n  let a\n    let b\n  ```",
};

/** Attribute and class order, how `<`, `>` and `&` are escaped, and the random ids of code groups, do not matter. */
const normalize = (html: string) =>
  html
    .replace(/\b(group|tab)-[\w-]+/g, "$1")
    .replaceAll("&#x3C;", "&lt;")
    .replaceAll("&gt;", ">")
    .replace(/&(#x26|amp);/g, "&")
    .replace(/<(pre|span)( [^>]*)>/g, (_, tag, attrs: string) => {
      const sorted = [...attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)]
        .map(([, name, value = ""]) => `${name}="${name === "class" ? value.split(" ").sort().join(" ") : value}"`)
        .sort();
      return `<${tag} ${sorted.join(" ")}>`;
    });

for (const [name, markdown] of Object.entries(blocks)) {
  test(`renders like VitePress with Shiki: ${name}`, async () => {
    assert.equal(normalize(await render(markdown, oxmark())), normalize(await render(markdown, {})));
  });
}

test("follows the language options of VitePress", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const grammar = {
    name: "shout",
    scopeName: "source.shout",
    patterns: [{ match: "[A-Z]+", name: "keyword" }],
    repository: {},
  };
  const options = { languages: [grammar], languageAlias: { mylang: "js" }, defaultHighlightLang: "ts" };
  for (const lang of ["shout", "mylang", ""]) {
    const markdown = `\`\`\`${lang}\nlet a: number = "HEY"\n\`\`\``;
    assert.equal(normalize(await render(markdown, oxmark(options))), normalize(await render(markdown, options)), lang);
  }
  assert.deepEqual(warn.mock.calls.map((call) => call.arguments), []);

  const html = await render("```nope\nlet a\n```", oxmark(options));
  assert.match(html, /--shiki-light:#D73A49[^>]*>let</);
  assert.match(String(warn.mock.calls[0]!.arguments[0]), /'nope'/);
});

test("highlights Vue like VitePress with the grammars of @shikijs/langs", async () => {
  const markdown = '```vue\n<script setup lang="ts">\nlet a: number\n</script>\n<p :a="b">{{ a + 1 }}</p>\n```';
  const actual = await render(markdown, oxmark({ languages: vue }));
  assert.equal(normalize(actual), normalize(await render(markdown, {})));
});

test("reads the info string of VitePress 2", () => {
  const highlight = oxmark().highlight as (code: string, lang: string, attrs: string) => string;
  const v1 = highlight("let a\nlet b", "ts:line-numbers=5", "2");
  assert.match(v1, /<span class="line">.*\n<span class="line highlighted">/);
  assert.equal(highlight("let a\nlet b", "ts:line-numbers=5{2}", ""), v1);
  assert.equal(highlight("let a\nlet b", "ts", "{2}"), v1);
});

test("refuses the options that need Shiki", () => {
  assert.throws(() => oxmark({ theme: "nord" }), /markdown\.theme/);
  assert.throws(() => oxmark({ codeTransformers: [] }), /markdown\.codeTransformers/);
  assert.throws(() => oxmark({ languages: [() => import("@shikijs/langs/vue")] }), /markdown\.languages/);
});

test("draws a diagram for each color mode, with unique ids", async () => {
  const html = await render(flowchart + "\n" + flowchart, oxmark());
  const [first, second] = html.split("\n").filter(Boolean).map(diagram);
  assert.doesNotMatch(html, /class="copy"|<style|<svg/);
  const ids = [...`${first}${second}`.matchAll(/<svg id="([^"]*)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, 4);
  assert.match(first!, /<div class="oxmark-light">.*Start.*<div class="oxmark-dark">.*Start/s);
  assert.equal(await render(flowchart + "\n" + flowchart, oxmark()), html);
});

test("keeps the theme that the author chose", async () => {
  for (const source of [
    "--- \nconfig:\n  theme: forest\n---\nflowchart LR\n  A --> B",
    '%%{init: {"theme": "forest"}}%%\nflowchart LR\n  A --> B',
  ]) {
    assert.doesNotMatch(diagram(await render(`\`\`\`mermaid\n${source}\n\`\`\``, oxmark())), /class="oxmark-dark"/);
  }
  const title = '```mermaid\n---\ntitle: "Color theme: dark"\n---\nflowchart LR\n  A --> B\n```';
  assert.match(diagram(await render(title, oxmark())), /class="oxmark-dark"/);
});

test("keeps the gradients of Sankey diagrams apart", async () => {
  const html = diagram(await render("```mermaid\nsankey-beta\n\nA,B,10\nB,C,5\n```", oxmark()));
  const ids = [...html.matchAll(/<linearGradient id="([^"]*)"/g)].map((match) => match[1]!);
  assert.equal(new Set(ids).size, 4);
  for (const id of ids) assert.ok(html.includes(`url(#${id})`), id);
});

test("gives plain HTML to content loaders, whose output Vue does not compile", async () => {
  assert.match(await render(flowchart, oxmark(), {}), /^<div class="oxmark-mermaid"><style>.*<svg/);
});

test("shows the source of a diagram that does not parse, of mmd fences and in code groups", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const broken = await render("```mermaid\nflowchart LR\n  A[\n```", oxmark());
  assert.match(broken, /<div class="language-mermaid.*<pre/);
  assert.match(String(warn.mock.calls[0]!.arguments[0]), /a\.md/);
  assert.match(await render(flowchart.replace("mermaid", "mmd"), oxmark()), /<pre/);
  assert.equal(warn.mock.callCount(), 1);
  assert.match(await render(`::: v-pre\n${flowchart}:::`, oxmark()), /<pre/);
  const group = await render(`::: code-group\n${flowchart}:::\n\n${flowchart}`, oxmark());
  assert.equal(group.match(/<pre/g)?.length, 1);
  assert.equal(group.match(/v-html/g)?.length, 1);
  assert.equal(warn.mock.callCount(), 1);
});

test("runs the user's own config, and draws diagrams alongside Shiki", async () => {
  const config: MarkdownOptions["config"] = (md) => {
    md.renderer.rules.hr = () => "<hr class=mine>";
  };
  assert.match(await render("***", oxmark({ config })), /mine/);
  const html = await render(`${flowchart}\n\`\`\`js\nlet a\n\`\`\``, { theme: "nord", config: (md) => mermaid(md) });
  assert.match(html, /v-html.*class="shiki nord/s);
});
