# vitepress-plugin-oxmark

[Oxmark](https://github.com/oxmark/oxmark) for [VitePress](https://vitepress.dev):

- **Mermaid diagrams as SVG, at build time.** `mermaid` fences are drawn by
  [oxmaid](https://github.com/oxmark/oxmaid), in light and dark. Readers do not download Mermaid.
- **Code blocks highlighted without Shiki**, by [oxlight](https://github.com/oxmark/oxlight), with
  the same HTML: line highlighting, diffs, focus, line numbers and code groups work as before.

Both run in WebAssembly, through [`@oxmark/oxmark`](https://github.com/oxmark/oxmark-js).

## Usage

```sh
npm install -D vitepress-plugin-oxmark
```

Wrap your `markdown` options in `.vitepress/config.ts`:

```ts
import { defineConfig } from "vitepress";
import { oxmark } from "vitepress-plugin-oxmark";

export default defineConfig({
  markdown: oxmark({ lineNumbers: true }),
});
```

To draw the diagrams and keep Shiki, use the markdown-it plugin alone:

```ts
import { defineConfig } from "vitepress";
import { mermaid } from "vitepress-plugin-oxmark";

export default defineConfig({
  markdown: {
    theme: "nord",
    config(md) {
      md.use(mermaid);
    },
  },
});
```

It needs Node.js 22 or later, and VitePress 1.6 or 2.0 alpha.

## Diagrams

- A diagram that sets its own theme (`%%{init: {"theme": "forest"}}%%` or front matter) keeps it in
  both color modes.
- When a diagram does not parse, the build prints a warning and the page shows its source.
- Use a `mmd` fence to show the source of a diagram. `mermaid` fences show their source too in code
  groups and `::: v-pre` containers. Inside a `<div v-pre>` they show nothing.
- `createContentLoader({ render: true })` gets the diagrams with VitePress 1, not yet with 2.
- The text of diagrams is not in the local search index.

## Limitations of the highlighting

- The themes are GitHub light and dark, VitePress's defaults. `markdown.theme`,
  `markdown.codeTransformers`, `markdown.shikiSetup`, `markdown.colorReplacements` and
  `markdown.highlight` throw an error.
- `markdown.languages` takes loaded grammars, not functions or promises.
- `[!code ...]` comments follow Shiki 4, which VitePress 2 uses: `[!code info]` works, and a
  comment with other text marks its own line.
- VitePress 2 adjusts a few theme colors for contrast, and keeps the `$` of shell commands out of
  the selection. Oxmark does neither.
- `ansi` blocks are not highlighted.
- Code nested in a Markdown block is not highlighted.
- In `vue` blocks, directives and `{{ }}` are colored as plain HTML, because the bundled grammars
  do not apply Vue's template grammars. Until this is fixed, load Shiki's (`npm install -D
  @shikijs/langs@2`):

  ```ts
  import vue from "@shikijs/langs/vue";

  oxmark({ languages: vue });
  ```

## Development

The tests need Node.js 22.18 or later.

```sh
npm ci
npm run build
npm test        # compares with the HTML of VitePress and Shiki
```

## License

Apache-2.0.
