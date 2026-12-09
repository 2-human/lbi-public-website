// Account: profile, access, billing (phase 3).
import { esc } from "./md.js?v=dc45cd6615";
export function view(ctx, main, part) {
  const T = ctx.T, title = { profile: T.profile, access: T.access, billing: T.billing }[part] || T.profile;
  main.innerHTML = `<p class="eyebrow">${esc(T.account)}</p><h1>${esc(title)}</h1><p class="m-empty">${esc(T.comingSoon)}</p>`;
}
