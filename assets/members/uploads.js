// Your uploads: the company's own folders and documents (phase 2).
import { esc } from "./md.js";
export function view(ctx, main) {
  main.innerHTML = `<p class="eyebrow">${esc(ctx.T.nav)}</p><h1>${esc(ctx.T.uploads)}</h1><p class="m-empty">${esc(ctx.T.comingSoon)}</p>`;
}
