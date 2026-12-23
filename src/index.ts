import { createHash } from "node:crypto";
import { bundledHighlighter, toHtml, type TransformerName } from "@oxmark/oxmark";
import type { MarkdownOptions, MarkdownRenderer } from "vitepress";

/** The transformers that VitePress enables, for `// [!code ...]`. */
const transformers: TransformerName[] = [
  "notation-diff",
  "notation-focus",
  "notation-highlight",
  "notation-error-level",
];

/**
 * A line with nothing but `// [!code ...]` comments, which the transformers remove.
 * shortcut: takes `//` for a comment in every language, use Oxmark's own count once `meta-highlight` gives it.
 */
const notationLine =
  /^\s*(?:\{\s*)?(?:\/\/|\/\*|<!--|["'#]|;{1,2}|%{1,2}|--|\*)\s*(?:\[!code (?:\+\+|--|focus|highlight|hl|error|warning|info)(?::\d+)?\]\s*)+(?:\*\/\s*\}?|-->)?\s*$/;

/**
 * Shows the diagram of the color mode, undoes the line height that VitePress gives to the labels, and
 * the blending of Sankey links, which makes them black on a dark page.
 */
const diagramCss =
  ".dark .oxmark-light,html:not(.dark) .oxmark-dark{display:none}" +
  ".oxmark-mermaid foreignObject p{line-height:inherit!important}" +
  ".oxmark-dark .link{mix-blend-mode:normal!important}";

/** Options that only mean something to Shiki, which does not run. */
const shikiOnly = ["highlight", "theme", "codeTransformers", "shikiSetup", "colorReplacements"];

/**
 * VitePress's `markdown` options with Oxmark: code blocks highlighted by
 * Oxlight instead of Shiki, and `mermaid` fences drawn by Oxmaid.
 */
export function oxmark(options: MarkdownOptions = {}): MarkdownOptions {
  for (const name of shikiOnly) {
    if (options[name as keyof MarkdownOptions]) {
      throw new Error(
        `vitepress-plugin-oxmark: "markdown.${name}" needs Shiki. ` +
          'To keep Shiki and only draw the diagrams, use "config: (md) => { md.use(mermaid) }" instead of oxmark().',
      );
    }
  }
  return {
    ...options,
    highlight: createHighlight(options),
    config(md: MarkdownRenderer) {
      mermaid(md);
      return options.config?.(md);
    },
  };
}

function createHighlight({ languages = [], languageAlias = {}, defaultHighlightLang = "txt" }: MarkdownOptions) {
  // Names are Shiki's own languages, which are bundled. The rest are TextMate grammars.
  // shortcut: the highlighter is shared, so `vitepress dev` forgets a removed grammar only when restarted.
  for (const language of (languages as unknown[]).flat()) {
    if (typeof language === "string") continue;
    if (!(language as { scopeName?: string }).scopeName) {
      throw new Error('vitepress-plugin-oxmark: "markdown.languages" takes loaded grammars, not functions or promises.');
    }
    bundledHighlighter().loadLanguage(JSON.stringify(language));
  }
  const aliases = new Map(Object.entries(languageAlias).map(([alias, name]) => [alias.toLowerCase(), name]));

  return (source: string, info: string, attrs: string): string => {
    // VitePress 1 gives ("ts:line-numbers", "1,3"), and VitePress 2 ("ts:line-numbers{1,3}", "").
    const name = /^[^\s:={[]*/.exec(info)![0];
    const lines = /(?:^|[\s{])(\d[\d,-]*)(?=[}\s]|$)/.exec(`${info.slice(name.length)} ${attrs}`)?.[1];
    const isVue = name.endsWith("-vue");
    const requested = (isVue ? name.slice(0, -4) : name).toLowerCase() || defaultHighlightLang;

    // Vue evaluates the `{{ }}` of `-vue` blocks: hide them, so that they are not split into tokens.
    const mustaches: string[] = [];
    let marker = "mustache";
    while (source.includes(marker)) marker += "x";
    const code = (isVue ? source.replace(/\{\{.*?\}\}/g, (m) => `${marker}${mustaches.push(m)}z`) : source).trimEnd();

    let html = highlightWith(aliases.get(requested) ?? requested, code, lines);
    if (!html) {
      console.warn(`\nOxmark does not know the language '${requested}', falling back to '${defaultHighlightLang}'.`);
      html = highlightWith(defaultHighlightLang, code, lines) ?? highlightWith("txt", code, lines)!;
    }
    if (!isVue) html = html.replace("<pre", "<pre v-pre");
    return html.replace(new RegExp(`${marker}(\\d+)z`, "g"), (_, i) => mustaches[i - 1]!);
  };
}

/** Highlights like VitePress does with Shiki, or returns `undefined` for an unknown language. */
function highlightWith(lang: string, code: string, lines = ""): string | undefined {
  const html = toHtml(fence(lang, code), { transformers, mermaid: "off" });
  if (!html.includes(' class="shiki shiki-themes ')) return;

  const classes = /<pre[^>]* class="([^"]*)"/
    .exec(html)![1]!
    .replace(" dark:github-dark", "")
    .replace("has-focused", "has-focused-lines");
  // Oxmark's `meta-highlight` counts the lines without the removed ones, and Shiki counts them all.
  const ranges = lines.split(",").map((range) => range.split("-").map(Number));
  const highlighted = code
    .split("\n")
    .map((text, i) => ({ text, on: ranges.some(([start, end]) => i + 1 >= start! && i + 1 <= (end || start!)) }))
    .filter(({ text }) => !notationLine.test(text));
  let line = 0;
  // `<` is always escaped in the code, so these only match Oxmark's own tags.
  const body = html
    .slice(html.indexOf(">", html.indexOf("<code")) + 1, html.lastIndexOf("</code>"))
    .replaceAll('\n</span><span class="line', '</span>\n<span class="line')
    .replaceAll('<span style="color:', '<span style="--shiki-light:')
    .replace(/<span class="line([^"]*)"/g, (_, classes: string) => {
      const mark = highlighted[line++]?.on && !classes.includes("highlighted") ? " highlighted" : "";
      return `<span class="line${classes.replace("focused", "has-focus")}${mark}"`;
    })
    // Without it, the background of an empty line has no height.
    .replace(/(<span class="line [^"]+">)<\/span>/g, "$1<wbr></span>");
  return `<pre class="${classes} vp-code" tabindex="0"><code>${body}</code></pre>`;
}

/**
 * A markdown-it plugin that draws `mermaid` fences as SVG. {@link oxmark}
 * includes it: use it alone to keep Shiki.
 */
export function mermaid(md: MarkdownRenderer): void {
  const next = md.renderer.rules.fence!;
  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const { info, content } = tokens[idx]!;
    const inside = (container: string) =>
      tokens
        .slice(0, idx)
        .findLast((token) => token.type.startsWith(`container_${container}_`))
        ?.type.endsWith("_open");
    // A code group shows and hides code blocks, not diagrams, and Vue ignores `v-html` in `v-pre`.
    if (!/^\s*mermaid(?![\w-])/.test(info) || inside("code-group") || inside("v-pre")) {
      return next(tokens, idx, options, env, self);
    }

    const page: string = env?.relativePath ?? "";
    const id = `oxmark-${createHash("sha256").update(`${page}:${idx}:${content}`).digest("hex").slice(0, 12)}`;
    const light = draw(content, id);
    if (!light) {
      console.warn(`\nOxmark could not draw a Mermaid diagram${page && ` of ${page}`}, showing its source.`);
      return next(tokens, idx, options, env, self);
    }

    const dark = draw(`${content}\n%%{init: {"theme": "redux-dark-color"}}%%`, `${id}-dark`);
    const config = content.match(/^\s*---[ \t]*\n[^]*?\n\s*---|%%\{[^]*?\}%%/g)?.join("\n") ?? "";
    // A theme chosen by the author applies to both modes.
    const single = !dark || /(?:^|[{,])\s*["']?theme["']?\s*:/m.test(config);
    const html =
      `<style>${diagramCss}</style>` +
      (single ? light : `<div class="oxmark-light">${light}</div><div class="oxmark-dark">${dark}</div>`);
    // `createContentLoader` gives no page, and its HTML does not go through Vue.
    if (!page) return `<div class="oxmark-mermaid">${html}</div>\n`;
    // `v-html`, because Vue drops the `<style>` elements of its templates and would evaluate `{{ }}`.
    return `<div class="oxmark-mermaid" v-html="${md.utils.escapeHtml(JSON.stringify(html))}"></div>\n`;
  };
}

function draw(source: string, idPrefix: string): string | undefined {
  const html = toHtml(fence("mermaid", source), { idPrefix, highlighter: false });
  if (!html.includes("<svg")) return;
  return (
    html
      // Mermaid's own script would draw again on this class.
      .replace('<div class="mermaid"', "<div")
      // Oxmaid does not prefix the ids of Sankey gradients.
      .replace(/(id="|#)(?=linearGradient-\d)/g, `$1${idPrefix}-`)
  );
}

/** A fence longer than any run of tildes in the code. */
function fence(info: string, code: string): string {
  const tildes = "~".repeat(Math.max(2, ...(code.match(/~+/g) ?? []).map((run) => run.length)) + 1);
  return `${tildes}${info}\n${code}\n${tildes}`;
}
