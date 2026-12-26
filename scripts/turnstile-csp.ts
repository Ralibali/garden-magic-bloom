const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";

/** True when the app build turns Turnstile on (see src/lib/authCaptcha.ts). */
export function turnstileEnabled(env: Record<string, string | undefined>): boolean {
  return env.VITE_AUTH_CAPTCHA_ENABLED?.trim().toLowerCase() === "true" && Boolean(env.VITE_TURNSTILE_SITE_KEY?.trim());
}

/** Lets the CSP load the Turnstile script and frame. Other directives are unchanged. */
export function allowTurnstile(html: string): string {
  return html.replace(/(<meta\s+http-equiv="Content-Security-Policy"\s+content=")([^"]*)(")/i, (_match, start, policy: string, end) => {
    const directives = policy.split(";").map((part) => part.trim()).filter(Boolean);
    const add = (name: string) => {
      const index = directives.findIndex((part) => part.split(/\s+/)[0] === name);
      if (index === -1) { directives.push(`${name} ${TURNSTILE_ORIGIN}`); return; }
      const sources = directives[index].split(/\s+/).slice(1).filter((source) => source !== "'none'");
      if (!sources.includes(TURNSTILE_ORIGIN)) sources.push(TURNSTILE_ORIGIN);
      directives[index] = [name, ...sources].join(" ");
    };
    add("script-src");
    add("frame-src");
    return `${start}${directives.join("; ")}${end}`;
  });
}
