import { defineConfig } from "vite";

// Inlinează CSS-ul (≈3 kB gzip) în index.html la build, ca să nu blocheze prima randare.
function inlineCss() {
  return {
    name: "inline-css",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const html = Object.values(bundle).find((f) => f.fileName === "index.html");
      if (!html) return;
      let source = String(html.source);
      for (const file of Object.values(bundle)) {
        if (!file.fileName.endsWith(".css")) continue;
        const tag = new RegExp(`<link[^>]+href="/${file.fileName}"[^>]*>`);
        if (tag.test(source)) {
          source = source.replace(tag, () => `<style>${file.source}</style>`);
          delete bundle[file.fileName];
        }
      }
      html.source = source;
    },
  };
}

export default defineConfig({
  server: { host: true, port: 5205 },
  preview: { host: true, port: 5205 },
  build: { target: "es2019", assetsInlineLimit: 0 },
  plugins: [inlineCss()],
});
